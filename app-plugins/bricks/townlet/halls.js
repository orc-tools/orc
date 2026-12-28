// The three kinds of hall: the brick factory, the house on the corner and the
// rocket. They count in studs from the corner of a field of six by six.
import { blown, dot, drawPlanLines as draft, GLOW, patch } from '/js/townlet-draft.js';
import { block, brick, BRICK, FRONT, hazard, on, pane, planned, PLATE, round, spot, STUD, studs, TAU, TURN, upright, walls } from './bricks.js';

/** Puts a hall on the studs of its plot. Townlet's spot for it is 0.8 behind the middle, so this corner is three studs from the edges. */
export const snapped = (kit, draw) => kit.group({ at: [-2.2, 0, -2.2] }, () => draw(kit));

/** A gear that faces +z. */
function gear(kit, color, radius, at, look) {
  kit.group({ at }, () => {
    kit.post(color, [radius * 0.8, 0.1], [0, 0, 0], { tilt: TURN, sides: 14, ...look });
    for (let i = 0; i < 8; i++) kit.group({ lean: (i / 8) * TAU }, () => kit.box(color, [radius * 0.3, radius * 0.3, 0.1], [0, radius * 0.72, 0.05], look));
    kit.post('black', [radius * 0.32, 0.05], [0, 0, 0.08], { tilt: TURN, sides: 10 });
  });
}

/** Red and white rings, and a dark mouth. Round bricks come one brick tall. */
function chimney(kit, [x, y, z], bricks, busy) {
  round(kit, 'black', [1.05, 1], [x, y, z]);
  for (let i = 0; i < bricks; i++) round(kit, i % 2 ? 'white' : 'red', [0.82, BRICK], [x, y + 1 + i * BRICK, z]);
  const top = y + 1 + bricks * BRICK;
  round(kit, 'red', [1, 1], [x, top, z]);
  round(kit, 'black', [0.62, 0.2], [x, top + 1, z]);
  if (busy) kit.smoke('smoke', [x * STUD, (top + 1) * PLATE, z * STUD], { size: 0.34, height: 2.4, count: 5, speed: 0.1 });
}

/** The factory: goods come out at the front, and it gets chimneys, storeys and skylights. */
function factory(kit, level, busy) {
  const [body, trim] = kit.pick([['red', 'blue'], ['blue', 'red'], ['green', 'yellow']]);
  block(kit, 'slate', [6, 1, 6], [0, 0, 0]);
  walls(kit, [body, body, 'white'], [6, 6], [0, 1, 0], [['left', 1, 5, 0, 2], ['right', 1, 5, 1, 1]]);
  for (const from of [1, 3]) pane(kit, 'right', [from + 1, 4, 5.9], [2, BRICK], { lit: busy });
  // The gate, with its shutter half way up and a belt that comes out of it.
  on(kit, 'left', [3, 1, 5.6], () => {
    kit.box('black', [2.4, 1.44, 0.1]);
    for (let i = 0; i < 3; i++) kit.box('grey', [2.2, 0.16, 0.14], [0, 1.26 - i * 0.19, 0.06], { shade: 1.1 });
    for (const x of [-1.12, 1.12]) kit.box(trim, [0.18, 1.44, 0.3], [x, 0, 0.06]);
    hazard(kit, 2.6, 0.24, [0, 1.42, 0.3], 0.14);
  });
  block(kit, 'black', [2, 1.4, 2], [2, 1, 5.4]);
  brick(kit, 'yellow', [2, BRICK, 1], [2, 2.4, 6.2]);
  // A flat roof with an edge.
  block(kit, trim, [6, 2, 6], [0, 10, 0]);
  studs(kit, trim, [6, 6], [0, 12, 0], { name: 'edge', keep: (i, j) => i === 5 || j === 5 || (i < 2 && j > 3) });
  chimney(kit, [1, 12, 3], level >= 4 ? 4 : 3, busy);
  if (level >= 2) {
    chimney(kit, [1, 12, 1], 5, busy);
    on(kit, 'left', [4, 8.6, 6], () => {
      kit.box(trim, [1.2, 1.3, 0.14]);
      gear(kit, 'white', 0.5, [0, 0.65, 0.14]);
    });
  }
  if (level >= 3) {
    walls(kit, [trim, trim], [4, 4], [2, 12, 0], [['left', 1, 3, 0, 1], ['right', 1, 3, 0, 1]]);
    pane(kit, 'left', [4, 12, 3.9], [2, BRICK], { lit: busy });
    pane(kit, 'right', [2, 12, 5.9], [2, BRICK], { lit: busy });
    brick(kit, 'white', [4, 1, 4], [2, 18, 0]);
  }
  if (level >= 4) {
    // Skylights that lean to the light.
    for (const x of [2, 4]) {
      block(kit, 'white', [2, 1, 2], [x, 12, 4]);
      kit.wedge('white', [1.2, 0.7, 1.2], [(x + 1) * STUD, 13 * PLATE, 5 * STUD]);
      kit.wedge('glass', [0.96, 0.62, 1.1], [(x + 1) * STUD, 13 * PLATE + 0.1, 5 * STUD], { lit: busy && 'light' });
    }
  }
  if (level >= 5) {
    walls(kit, [body, 'white'], [2, 2], [3, 19, 1]);
    brick(kit, trim, [2, 1, 2], [3, 25, 1]);
    for (const wall of ['left', 'right']) on(kit, wall, [wall === 'left' ? 4 : 2, 20.6, wall === 'left' ? 3 : 5], () => gear(kit, 'yellow', 0.42, [0, 0.42, 0.04]));
    round(kit, 'black', [0.25, 3], [4, 26, 2]);
    kit.ball('red', 0.13, [4 * STUD, 29.3 * PLATE, 2 * STUD], { glow: busy ? 1 : 0, blink: 0.4 });
  }
}

/** The house on the corner: a shop with an awning, a floor for every level, and a sign on the roof. */
function house(kit, level, busy) {
  const [first, second] = kit.pick([['sand', 'azure'], ['azure', 'coral'], ['coral', 'sand'], ['lilac', 'white']]);
  block(kit, 'grey', [6, 1, 6], [0, 0, 0]);
  walls(kit, ['white', 'white'], [6, 6], [0, 1, 0], [['left', 1, 5, 0, 2], ['right', 1, 3, 0, 2], ['right', 4, 5, 0, 2]]);
  pane(kit, 'left', [3, 1, 5.9], [4, 6], { lit: busy, frame: 'brown' });
  pane(kit, 'right', [2, 1, 5.9], [2, 6], { lit: busy, frame: 'brown' });
  on(kit, 'right', [4.5, 1, 5.9], () => {
    kit.box('green', [0.54, 1.38, 0.12]);
    kit.window([0.3, 0.6], [0, 0.6, 0.06], { lit: busy });
  });
  for (const [wall, long] of [['left', 6], ['right', 6]]) {
    for (let i = 0; i < long; i++) on(kit, wall, [i + 0.5, 5.4, 6], () => kit.wedge(i % 2 ? 'white' : 'red', [STUD, 0.42, 0.7], [0, 0, 0.35]));
  }
  const top = 8 + (Math.min(level, 4) - 1) * 5;
  block(kit, 'white', [6, 1, 6], [0, 7, 0]);
  for (let floor = 0; floor < Math.min(level, 4) - 1; floor++) {
    const y = 8 + floor * 5;
    const color = floor % 2 ? second : first;
    block(kit, color, [6, 1, 6], [0, y, 0]);
    walls(kit, [color], [6, 6], [0, y + 1, 0], [['left', 1, 5, 0, 1], ['right', 1, 5, 0, 1]]);
    for (const from of [1, 3]) for (const wall of ['left', 'right']) {
      pane(kit, wall, [from + 1, y + 1, 5.9], [2, BRICK], { lit: busy && (from + floor) % 3 !== 0 });
      if (from === 1 + (floor % 2) * 2) on(kit, wall, [from + 1, y + 0.7, 6], () => {
        kit.box('brown', [1, 0.16, 0.22], [0, 0, 0.11]);
        for (let i = 0; i < 4; i++) kit.ball('flower', 0.11, [i * 0.25 - 0.375, 0.24, 0.13], { detail: 0 });
      });
    }
    block(kit, 'white', [6, 1, 6], [0, y + 4, 0]);
  }
  // The roof has an edge all around and a hatch.
  studs(kit, 'white', [6, 6], [0, top, 0], { name: 'rim', keep: (i, j) => i === 5 || j === 5 });
  block(kit, 'slate', [5, 0.3, 5], [0, top, 0]);
  if (level < 5) brick(kit, 'red', [2, BRICK, 1], [1, top, 1]);
  else {
    // A sign that says what a terminal says.
    kit.group({ at: [3 * STUD, top * PLATE, 3 * STUD], turn: FRONT }, () => {
      for (const x of [-0.9, 0.9]) kit.box('grey', [0.14, 0.5, 0.14], [x, 0, 0]);
      kit.box('black', [2.5, 1.2, 0.2], [0, 0.42, 0], { round: 0.06 });
      const glow = { glow: busy ? 1 : 0.35 };
      kit.bar('prompt', [-0.75, 1.3, 0.12], [-0.3, 1.02, 0.12], 0.13, glow).bar('prompt', [-0.3, 1.04, 0.12], [-0.75, 0.76, 0.12], 0.13, glow);
      kit.box('prompt', [0.66, 0.13, 0.05], [0.42, 0.72, 0.12], glow);
      if (busy) kit.light('prompt', 1.6, [0, 1, 0.5], { strength: 0.5, halo: 1.5, day: 0 });
    });
  }
}

/** The rocket: every level puts another stage under its nose. */
function rocket(kit, level, busy) {
  const [stripe, tip] = kit.pick([['red', 'red'], ['blue', 'yellow'], ['yellow', 'blue']]);
  const [cx, cz] = [3, 3];
  // The pad. Whatever moves around here stays behind the line.
  block(kit, 'slate', [6, 1, 6], [0, 0, 0]);
  studs(kit, 'slate', [6, 6], [0, 1, 0], { name: 'pad', keep: (i, j) => Math.hypot(i - 2.5, j - 2.5) > 2.6 });
  for (const wall of ['left', 'right']) on(kit, wall, [3, 0, 6], () => hazard(kit, 3.6, PLATE + 0.005, [0, 0, 0], 0.06));
  const at = y => [cx, y, cz];
  round(kit, 'black', [1.5, 1], at(1));
  kit.spun('grey', [[0.62, 0], [0.42, 0.45], [0.5, 0.5]], [cx * STUD, 2 * PLATE, cz * STUD], { sides: 12 });
  const wide = 1.45;
  let y = 4;
  for (let i = 0; i < level; i++) {
    round(kit, 'white', [wide, BRICK], at(y));
    round(kit, i % 2 ? 'slate' : stripe, [wide + 0.03, 1], at(y + BRICK));
    if (i % 2 === 0) {
      kit.group({ at: [cx * STUD, (y + BRICK / 2) * PLATE, cz * STUD], turn: FRONT }, () => {
        kit.post('yellow', [0.27, 0.1], [0, 0, wide * STUD - 0.04], { tilt: TURN, sides: 12 });
        kit.post('glass', [0.19, 0.06], [0, 0, wide * STUD + 0.05], { tilt: TURN, sides: 12, lit: busy });
      });
    }
    y += BRICK + 1;
  }
  // Four fins, and the nose.
  for (let i = 0; i < 4; i++) {
    kit.group({ at: [cx * STUD, 0, cz * STUD], turn: i * TURN }, () => {
      upright(kit, stripe, [[0.8, 0.95], [1.62, 0.35], [1.62, 1.05], [0.8, 2.1]], 0.16, [0, 0, -0.08]);
    });
  }
  kit.spun('white', [[wide * STUD, 0], [wide * STUD * 0.86, 0.36], [wide * STUD * 0.62, 0.7]], [cx * STUD, y * PLATE, cz * STUD], { sides: 12 });
  kit.spun(tip, [[wide * STUD * 0.64, 0], [wide * STUD * 0.4, 0.34], [0.14, 0.64], [0.05, 0.68]], [cx * STUD, y * PLATE + 0.7, cz * STUD], { sides: 12 });
  if (level >= 3) {
    // Boosters, on the two sides that can be seen.
    for (const angle of [-0.25, TURN + 0.25]) {
      const [dx, , dz] = spot(angle, 1.22);
      kit.group({ at: [cx * STUD + dx, 0.6, cz * STUD + dz] }, () => {
        kit.post('black', [0.2, 0.2, 0.26], [0, -0.1, 0], { sides: 10 });
        kit.post('white', [0.32, 2.4], [0, 0.1, 0], { sides: 10 });
        kit.post(stripe, [0.335, 0.24], [0, 1.7, 0], { sides: 10 });
        kit.cone(tip, [0.32, 0.6], [0, 2.5, 0], { sides: 10 });
      });
    }
  }
  if (level >= 4) {
    // The tower that holds it.
    for (const [x, z] of [[4.5, 0.2], [5.7, 0.2], [5.7, 1.4], [4.5, 1.4]]) block(kit, 'red', [0.25, 20, 0.25], [x, 1, z]);
    for (let floor = 1; floor <= 5; floor++) block(kit, 'grey', [1.7, 0.5, 1.7], [4.4, floor * 4, 0.1]);
    for (const y of [8.5, 16.5]) kit.bar('yellow', [4.8 * STUD, y * PLATE, 1.2 * STUD], [3.6 * STUD, y * PLATE, 2.4 * STUD], 0.16);
  }
  if (busy) for (const [x, z] of [[1, 5], [5, 1]]) kit.smoke('smoke', [x * STUD, 0.3, z * STUD], { size: 0.32, height: 1.1, count: 4, speed: 0.13 });
}

export const halls = [factory, house, rocket];

/** Studs along the two edges of a roof that can be seen. They say what all of this will be made of. */
const rim = (kit, wide, at) => studs(kit, 'planning', [wide, wide], at, { name: 'plan', keep: (i, j) => i === wide - 1 || j === wide - 1, ...GLOW });
/** A window of `w` studs by a brick. It stands where `on` puts it. */
const opening = (kit, wall, at, w = 2) => on(kit, wall, at, () => patch(kit, [w * STUD - 0.2, BRICK * PLATE - 0.16], [0, 0.08, 0.02]));

/** The same three as a plan. */
export const plans = [
  kit => {
    planned(kit, [6, 10, 6], [0, 0, 0]);
    planned(kit, [6, 2, 6], [0, 10, 0]);
    planned(kit, [4, 7, 4], [2, 12, 0]);
    rim(kit, 4, [2, 19, 0]);
    for (const along of [2, 4]) opening(kit, 'right', [along, 4, 6]);
    opening(kit, 'right', [2, 14, 6]);
    opening(kit, 'left', [4, 14, 4]);
    // The gate, and what comes out of it.
    on(kit, 'left', [3, 0, 6], () => draft(kit, [[-1.1, 0.1, 0.03], [-1.1, 1.6, 0.03], [1.1, 1.6, 0.03], [1.1, 0.1, 0.03]]));
    planned(kit, [2, BRICK, 1], [2, 1, 6.4]);
    for (const [z, bricks] of [[1, 5], [3, 3]]) {
      const top = (1 + bricks * BRICK) * PLATE;
      kit.group({ at: [STUD, 12 * PLATE, z * STUD] }, () => blown(kit, [[0.5, 0], [0.5, top], [0.6, top], [0.6, top + PLATE]], [0, 2, 3], { glass: 'print' }));
    }
  },
  kit => {
    planned(kit, [6, 8, 6], [0, 0, 0]);
    for (const y of [8, 13]) {
      planned(kit, [6, 5, 6], [0, y, 0]);
      for (const wall of ['left', 'right']) for (const along of [1.7, 4.3]) opening(kit, wall, [along, y + 1, 6]);
    }
    rim(kit, 6, [0, 18, 0]);
    // The awning of the shop.
    for (const wall of ['left', 'right']) {
      on(kit, wall, [3, 5.4, 6], () => draft(kit, [[-1.8, 0, 0.7], [1.8, 0, 0.7]], ...[-3, -2, -1, 0, 1, 2, 3].map(i => [[i * STUD, 0.42, 0], [i * STUD, 0, 0.7]])));
    }
  },
  kit => {
    planned(kit, [6, 1, 6], [0, 0, 0]);
    kit.group({ at: [3 * STUD, 0, 3 * STUD] }, () => {
      blown(kit, [[0.5, 0.5], [0.87, 0.96], [0.87, 1.92], [0.87, 2.88], [0.87, 3.84], [0.75, 4.2], [0.54, 4.54], [0.35, 4.88], [0, 5.24]], [1, 2, 3, 4, 6], { glass: 'print' });
      for (let i = 0; i < 4; i++) kit.group({ turn: i * TURN }, () => draft(kit, [[0.87, 0.95, 0], [1.62, 0.3, 0], [1.62, 1.05, 0], [0.87, 2.1, 0]]));
      kit.group({ turn: FRONT }, () => {
        for (const y of [1.44, 3.36]) dot(kit, 0.26, [0, y, 0.84]);
      });
    });
  },
];

/** How high the highest hall of every level reaches, without the chimneys. A crane has to swing over it. */
export const tops = [3.3, 4.2, 5.2, 6.2, 7.2];
