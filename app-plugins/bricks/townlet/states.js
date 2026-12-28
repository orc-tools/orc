// What stands on a plot to say how things go there. Each state has an outline
// of its own: a drawing on the ground, a crane, a tower with a lens, a question
// mark, a tick with bunting, a flag, or a heap of bricks.
import { block, brick, BRICK, FRONT, hazard, on, PLATE, round, sign, spot, STUD, TURN, upright, WHOLE } from './bricks.js';
import { snapped, tops } from './halls.js';

// Seen from above, the top of a dot hides half of the gap over it. So the gap is two bricks tall.
const QUESTION = [[[2.5, 2]], [], [], [[2.5, 3]], [[4.5, 2.5]], [[5, 2]], [[0, 2], [5, 2]], [[0.5, 6]]];
const TICK = [[[2, 2]], [[1, 4]], [[0, 2], [4, 2]], [[5, 2]], [[6, 2]]];
const CROSS = [[[0, 2], [5, 2]], [[1, 2], [4, 2]], [[2, 3]], [[1, 2], [4, 2]], [[0, 2], [5, 2]]];

/** A glow around a sign with its middle here. Townlet draws a glow 1.5 nearer to the viewer than it is, so it has to be this far behind the sign, or it would wash it out. */
const glowBehind = (kit, color, [x, y, z], halo, day) => kit.light(color, 1, [x - 1.85, y - 2.2, z - 1.85], { strength: 0.7, halo, day });

/** A sign beside the hall. Its posts lift it over the trees, and over the name of the next plot. */
function signpost(kit, color, rows) {
  const at = [-1.5, 0, 3.4];
  kit.group({ at, turn: FRONT }, () => {
    for (const side of [-1, 1]) {
      kit.box('slate', [0.4, 0.16, 0.5], [side * 0.62, 0, -0.18]);
      kit.box('black', [0.13, 4.1, 0.13], [side * 0.62, 0, -0.32]);
    }
    kit.group({ at: [0, 3.3, 0], scale: 0.52 }, () => sign(kit, color, rows, 0.6));
  });
  kit.light(color, 3.6, [at[0], 1.6, at[2] + 0.4], { strength: 0.8, day: 0.08 });
  glowBehind(kit, color, [at[0], 4.2, at[2]], 3.2, 0.2);
}

/** A board on two legs that keeps people out, facing +z. */
function barrier(kit, at, turn, draw) {
  kit.group({ at, turn }, () => {
    for (const side of [-1, 1]) kit.box('black', [0.12, 0.62, 0.12], [side * 0.46, 0, 0]).box('slate', [0.2, 0.1, 0.5], [side * 0.46, 0, 0]);
    draw(kit);
  });
}

/** A pallet with this many bricks on it. */
function pallet(kit, bricks) {
  kit.box('brown', [1.3, 0.14, 1.3], [0, 0.05, 0]);
  const colors = ['red', 'blue', 'yellow', 'green', 'white'];
  for (let i = 0; i < bricks; i++) {
    const [layer, side] = [Math.floor(i / 2), i % 2 - 1];
    const [size, at] = layer % 2 ? [[2, BRICK, 1], [-1, side]] : [[1, BRICK, 2], [side, -1]];
    brick(kit, colors[(i * 3) % 5], size, [at[0], 0.7 + layer * BRICK, at[1]]);
  }
}

/** The red lamp from the workbench. It bends towards +x. */
export function deskLamp(kit, busy = true) {
  kit.post('red', [0.36, 0.1], [0, 0, 0], { sides: 12 });
  kit.bar('red', [0, 0.08, 0], [-0.36, 0.86, 0], 0.09);
  kit.ball('black', 0.09, [-0.36, 0.88, 0], { detail: 0 });
  kit.bar('red', [-0.36, 0.88, 0], [0.26, 1.5, 0], 0.09);
  kit.group({ at: [0.26, 1.5, 0], lean: 0.5 }, () => {
    kit.post('red', [0.42, 0.4, 0.14], [0, -0.36, 0], { sides: 12 });
    kit.post('red', [0.13, 0.14], [0, 0.02, 0], { sides: 8, shade: 0.9 });
    kit.ball('light', [0.3, 0.12, 0.3], [0, -0.36, 0], { detail: 1, lit: busy && 'light' });
  });
}

/** The drawing lies on the ground, held down by a brick on each corner. The next one lies on the table. */
export function site(kit, { busy }) {
  kit.group({ at: [-0.4, 0, -0.4] }, () => {
    kit.box('print', [4.3, 0.08, 4.3], [0, 0.03, 0]);
    const line = (x, z, w, d) => kit.box('printed', [w, 0.02, d], [x, 0.105, z]);
    for (const side of [-1, 1]) {
      line(0, side * 2, 4.1, 0.05);
      line(side * 2, 0, 0.05, 4.1);
      line(0, side * 1.5, 3.1, 0.1);
      line(side * 1.5, 0, 0.1, 3.1);
      line(side * 0.5, 0, 0.04, 3);
      line(0, side * 0.5, 3, 0.04);
    }
    [['red', -1, 1], ['yellow', 1, 1], ['white', 1, -1], ['green', -1, -1]].forEach(([color, x, z]) => {
      brick(kit, color, [1, 2, 1], [(x * 2.1) / STUD - 0.5, 0.4, (z * 2.1) / STUD - 0.5]);
    });
  });
  kit.group({ at: [1.9, 0, 1.9], turn: FRONT }, () => {
    for (const x of [-0.52, 0.52]) kit.box('grey', [0.24, 0.5, 0.6], [x, 0, 0]);
    kit.box('white', [1.5, 0.12, 0.84], [0, 0.5, 0]);
    kit.box('print', [0.96, 0.04, 0.6], [0.1, 0.62, 0.06], { turn: 0.12 });
    kit.box('printed', [0.5, 0.02, 0.06], [0.1, 0.65, -0.06], { turn: 0.12 });
    kit.box('printed', [0.06, 0.02, 0.36], [0.14, 0.65, 0.06], { turn: 0.12 });
    kit.group({ at: [-0.56, 0.62, -0.16], scale: 0.5 }, () => deskLamp(kit, busy));
    if (busy) kit.light('light', 2.8, [0, 0.9, 0.3], { strength: 0.9, halo: 0.5, day: 0 });
  });
}

/** A yellow crane that swings a brick over the hall, and what it will lift next. */
export function works(kit, { level }) {
  const tall = tops[level - 1] + 1.4;
  kit.group({ at: [2.35, 0, -1.9] }, () => {
    block(kit, 'slate', [3, 1, 3], [-1.5, 0, -1.5]);
    for (const [x, z] of [[-1.4, 0.4], [0.4, 0.4], [0.4, -1.4]]) brick(kit, 'grey', [1, 2, 1], [x, 1, z]);
    const half = 0.29;
    for (const [x, z] of [[-1, 1], [1, 1], [1, -1]]) kit.bar('yellow', [x * half, PLATE, z * half], [x * half, tall, z * half], 0.11);
    const steps = Math.round((tall - PLATE) / 0.62);
    for (let i = 0; i < steps; i++) {
      const [from, to, side] = [PLATE + (i / steps) * (tall - PLATE), PLATE + ((i + 1) / steps) * (tall - PLATE), i % 2 ? half : -half];
      kit.bar('yellow', [side, from, half], [-side, to, half], 0.07);
      kit.bar('yellow', [half, from, side], [half, to, -side], 0.07);
    }
    kit.post('black', [0.42, 0.16], [0, tall, 0], { sides: 10 });
    const color = kit.pick(['red', 'blue', 'green', 'white']);
    kit.moving({ at: [0, tall + 0.16, 0] }, arm => {
      arm.box('yellow', [0.64, 0.66, 0.72], [0, 0, 0.05]);
      arm.box('glass', [0.5, 0.34, 0.05], [0, 0.22, 0.41], { lit: true });
      for (const side of [-1, 1]) {
        arm.bar('yellow', [side * 0.24, 0.66, 0], [0, 1.4, -0.05], 0.09);
        arm.bar('yellow', [side * 0.17, 0.72, 0.3], [side * 0.17, 0.72, 3.9], 0.09);
      }
      arm.bar('yellow', [0, 1.02, 0.2], [0, 1.02, 3.7], 0.08);
      for (let i = 0; i < 7; i++) arm.bar('yellow', [0.17, 0.74, 0.35 + i * 0.5], [0, 1.02, 0.6 + i * 0.5], 0.05).bar('yellow', [0, 1.02, 0.6 + i * 0.5], [0.17, 0.74, 0.85 + i * 0.5], 0.05);
      arm.bar('black', [0, 1.38, 0], [0, 1.04, 3.3], 0.04).bar('black', [0, 1.38, -0.1], [0, 0.8, -1.6], 0.04);
      // The other end carries the weight.
      arm.box('yellow', [0.44, 0.12, 1.5], [0, 0.66, -1]);
      arm.box('slate', [0.66, 0.74, 0.5], [0, 0.02, -1.6]);
      arm.group({ at: [0, 0.3, -1.86], turn: Math.PI }, () => hazard(arm, 0.66, 0.2, [0, 0, 0], 0.03));
      arm.ball('red', 0.12, [0, 1.1, 3.8], { detail: 0, glow: 1, blink: 0.4 });
      arm.box('black', [0.42, 0.34, 0.42], [0, 0.5, 3]);
      arm.moving({ at: [0, 0.55, 3] }, load => {
        for (const side of [-1, 1]) load.bar('black', [0, 0, 0], [side * 0.3, -1.3, 0], 0.035);
        brick(load, color, [2, BRICK, 1], [-1, -1.3 / PLATE - BRICK, -0.5], WHOLE);
      }, (load, t) => {
        load.position.y = Math.sin(t * 0.4) * 0.12;
        load.rotation.y = Math.sin(t * 0.23) * 0.6;
      });
    }, (arm, t) => {
      arm.rotation.y = -0.72 + Math.sin(t * 0.19) * 0.72;
    });
  });
  kit.group({ at: [2.3, 0, 2.15], turn: 0.2, scale: 0.72 }, () => pallet(kit, 2 + Math.min(level, 4)));
  barrier(kit, [-1.75, 0, 2.6], 0.12, () => hazard(kit, 1.2, 0.26, [0, 0.42, 0.08], 0.06));
}

/** From here Sheila looks at everything through a lens. */
export function tower(kit) {
  kit.shade([2.7, 2.7], [0, 0.06, 0], 0.4);
  block(kit, 'slate', [4, 1, 4], [-2, 0, -2]);
  for (const [x, z] of [[-2, 1], [1, 1], [1, -2]]) brick(kit, 'grey', [1, 1, 1], [x, 1, z]);
  for (let i = 0; i < 5; i++) block(kit, i % 2 ? 'reviewing' : 'white', [2, BRICK, 2], [-1, 1 + i * BRICK, -1]);
  on(kit, 'left', [0, 1, 1], () => kit.box('black', [0.42, 0.8, 0.06]).box('blue', [0.32, 0.74, 0.1]));
  for (const y of [1.9, 3.1]) for (const wall of ['left', 'right']) on(kit, wall, [0, y / PLATE, 1], () => kit.window([0.3, 0.42], [0, 0, 0.01], { lit: 'reviewing' }));
  kit.group({ at: [0, 16 * PLATE, 0] }, () => {
    kit.post('white', [0.66, 0.2, 0.86], [0, 0, 0], { sides: 8 });
    kit.spun('glass', [[0.78, 0], [1.06, 0.74]], [0, 0.2, 0], { sides: 8, lit: 'reviewing' });
    for (let i = 0; i < 8; i++) kit.bar('white', spot(i * FRONT + FRONT / 2, 0.79, 0.2), spot(i * FRONT + FRONT / 2, 1.07, 0.94), 0.08);
    kit.post('white', [1.18, 0.2, 1.1], [0, 0.94, 0], { sides: 8 });
    kit.post('slate', [0.8, 0.1], [0, 1.14, 0], { sides: 8 });
    // The lens shows its face to whoever looks at the town.
    kit.group({ at: [0, 1.2, 0], turn: FRONT }, () => {
      kit.bar('black', [-0.62, 0.04, 0], [-0.2, 0.5, 0], 0.24);
      kit.ring('black', [0.62, 0.24], [0.26, 0.98, 0], { tilt: TURN, sides: 16 });
      kit.post('reviewing', [0.56, 0.08], [0.26, 0.98, -0.04], { tilt: TURN, sides: 16, glow: 0.7 });
      kit.bar('white', [0, 1.02, 0.08], [0.2, 1.24, 0.08], 0.09);
    });
    kit.light('reviewing', 2.8, [0, 0.5, 0], { strength: 0.7, halo: 1.9, day: 0.25 });
    kit.moving({ at: [0, 0.5, 0] }, beam => {
      beam.ray('reviewing', [11, 3.4], [0, 0, 0], { tilt: 0.39, strength: 1.5, day: 0.55 });
    }, (beam, t) => {
      beam.rotation.y = t * 0.42;
    });
  });
}

/** A question mark on a column, so high that neither the trees nor the name of the next plot reach its hook. Nothing in town is brighter. */
export function signal(kit) {
  kit.group({ at: [0.5, 0, -0.35] }, () => {
    kit.pulse('waiting', 3.4, [0, 0.12, 0]);
    kit.group({ turn: FRONT }, () => {
      block(kit, 'slate', [4, 1, 3], [-2, 0, -1.5]);
      hazard(kit, 4 * STUD, PLATE + 0.005, [0, 0, 1.5 * STUD], 0.04);
      ['yellow', 'black'].forEach((color, i) => round(kit, color, [0.9, BRICK], [0, 1 + i * BRICK, 0]));
      kit.group({ at: [0, 7 * PLATE, 0], scale: 0.62 }, () => {
        sign(kit, 'waiting', QUESTION, 1);
        block(kit, 'black', [1.1, BRICK * 3, 0.6], [-0.55, 0, -1]);
      });
      for (const side of [-1, 1]) {
        round(kit, 'black', [0.32, 1], [side * 1.55, 1, 0.9]);
        kit.ball('waiting', [0.17, 0.2, 0.17], [side * 1.55 * STUD, 0.6, 0.9 * STUD], { glow: 1, blink: 0.5 });
      }
    });
    kit.light('waiting', 8.5, [1.5, 0.7, 2.2], { strength: 1.05, day: 0.32 });
    glowBehind(kit, 'waiting', [0, 4.4, 0], 5, 0.8);
  });
}

/** A tick beside the hall, and flags along both of its walls. */
export function bunting(kit) {
  signpost(kit, 'ready', TICK);
  const poles = [[-2.35, 2.05], [2.05, 2.05], [2.05, -2.35]];
  const tall = 3.1;
  poles.forEach(([x, z], i) => {
    round(kit, 'white', [0.32, 1], [x / STUD, 0, z / STUD]);
    kit.post('white', [0.07, tall], [x, 0, z], { sides: 8 });
    kit.ball('ready', 0.16, [x, tall + 0.08, z], { detail: 1, glow: 0.7 });
    if (!i) return;
    const [fx, fz] = poles[i - 1];
    const along = share => [fx + (x - fx) * share, tall - 0.1 - Math.sin(share * Math.PI) * 0.5, fz + (z - fz) * share];
    const count = 7;
    for (let k = 0; k < count; k++) {
      kit.bar('black', along(k / count), along((k + 1) / count), 0.04);
      const color = k % 2 ? ['red', 'yellow', 'blue'][(k >> 1) % 3] : 'ready';
      kit.group({ at: along((k + 0.5) / count), turn: i > 1 ? TURN : 0, sway: 0.1 }, () => {
        upright(kit, color, [[-0.22, 0], [0, -0.5], [0.22, 0]], 0.05, [0, 0, 0], { glow: k % 2 ? 0 : 0.55 });
      });
    }
  });
  kit.light('ready', 4.4, [2, 1, 2.2], { strength: 0.65, day: 0.05 });
}

/** A flag that can be seen above the roofs, with a golden brick at its foot. */
export function flag(kit) {
  kit.group({ at: [2.7, 0, -1.3] }, () => {
    brick(kit, 'slate', [3, 1, 3], [-1.5, 0, -1.5]);
    brick(kit, 'white', [1, 1, 1], [-0.5, 1, -0.5]);
    kit.post('white', [0.08, 5], [0, 2 * PLATE, 0], { sides: 8 });
    kit.ball('gold', 0.18, [0, 5.6, 0], { glow: 0.3 });
    kit.flag('done', [2.1, 1.5], [0, 3.86, 0], { turn: FRONT });
    kit.group({ at: [0.1, PLATE, 0.46], turn: FRONT, scale: 0.7 }, () => brick(kit, 'gold', [2, 2, 1], [-1, 0, -0.5], { ...WHOLE, glow: 0.3 }));
    kit.light('done', 3, [0, 1, 0.4], { strength: 0.6, day: 0 });
  });
}

/** It fell apart. Two walls still stand, in steps, and the rest is a heap. */
export function ruin(kit, { level, state }) {
  kit.shade([5, 5], [-0.3, 0.06, -0.3], 0.4);
  const colors = [kit.pick(['red', 'blue', 'green', 'coral']), 'white', kit.pick(['yellow', 'azure', 'grey'])];
  snapped(kit, () => {
    block(kit, 'slate', [6, 1, 6], [0, 0, 0]);
    const courses = 2 + level;
    for (let course = 0; course < courses; course++) {
      const long = 6 - Math.round((course / courses) * 4.6);
      const color = colors[course % 2];
      const y = 1 + course * BRICK;
      brick(kit, color, [long, BRICK, 1], [0, y, 0]);
      if (long > 2) brick(kit, color, [1, BRICK, long - 2], [0, y, 1]);
    }
  });
  for (let i = 0; i < 13 + level * 2; i++) {
    const [x, , z] = spot(kit.random(-0.5, 2.1), Math.sqrt(kit.random(0.02, 1)) * 2.1);
    const far = Math.hypot(x, z);
    const place = { at: [x - 0.3, PLATE + Math.max(0, 0.75 - far * 0.42) * kit.random(0.5, 1.6), z - 0.3], turn: kit.random(0, 6), tilt: kit.random(-0.5, 0.5), lean: kit.random(-0.4, 0.4) };
    const long = kit.random() < 0.6 ? 2 : 1;
    kit.group(place, () => brick(kit, colors[i % 3], [long, BRICK, 1], [-long / 2, 0, -0.5], WHOLE));
  }
  if (state !== 'failed') return;
  signpost(kit, 'failed', CROSS);
  for (const [at, turn] of [[[2.35, 0, 1.5], 1], [[1, 0, 2.6], 0.25]]) {
    barrier(kit, at, turn, () => {
      kit.box('white', [1.2, 0.26, 0.06], [0, 0.42, 0.08]);
      for (const x of [-0.4, 0, 0.4]) kit.box('failed', [0.22, 0.27, 0.07], [x, 0.415, 0.08], { glow: 0.2 });
    });
  }
}
