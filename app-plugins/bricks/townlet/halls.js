// The sets count in studs from the corner of a six by six building site.
// The yard runs from -1 to 11. Keep its front and right low for the crew,
// and the two sides of the building clear for the signal and the crane.
import { blown, dot, drawPlanLines as draft, gabled, GLOW, patch } from '/js/townlet-draft.js';
import { block, brick, BRICK, FRONT, hazard, on, pane, planned, PLATE, round, spot, STUD, studs, TAU, TURN, upright, walls } from './bricks.js';
import { wheels } from './traffic.js';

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
  // The air intake makes way for the first upstairs room.
  if (level < 3) {
    block(kit, 'slate', [2, 1, 2], [3, 12, 2]);
    for (let i = 0; i < 4; i++) block(kit, 'metal', [2, 0.5, 0.3], [3, 13, 2.1 + i * 0.5]);
  }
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
  const awning = kit.pick(['red', 'blue', 'green']);
  block(kit, 'grey', [6, 1, 6], [0, 0, 0]);
  walls(kit, ['white', 'white'], [6, 6], [0, 1, 0], [['left', 1, 5, 0, 2], ['right', 1, 3, 0, 2], ['right', 4, 5, 0, 2]]);
  pane(kit, 'left', [3, 1, 5.9], [4, 6], { lit: busy, frame: 'brown' });
  pane(kit, 'right', [2, 1, 5.9], [2, 6], { lit: busy, frame: 'brown' });
  on(kit, 'right', [4.5, 1, 5.9], () => {
    kit.box('green', [0.54, 1.38, 0.12]);
    kit.window([0.3, 0.6], [0, 0.6, 0.06], { lit: busy });
  });
  for (const wall of ['left', 'right']) {
    for (let i = 0; i < 6; i++) on(kit, wall, [i + 0.5, 5.4, 6], () => {
      const stripe = i % 2 ? 'white' : awning;
      kit.wedge(stripe, [STUD, 0.42, 0.7], [0, 0, 0.35]);
      kit.box(stripe, [STUD, 0.14, 0.12], [0, -0.14, 0.64]);
    });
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
  // A chimney and a glazed hatch until the rooftop sign goes up.
  studs(kit, 'white', [6, 6], [0, top, 0], { name: 'rim', keep: (i, j) => i === 5 || j === 5 });
  block(kit, 'slate', [5, 0.3, 5], [0, top, 0]);
  if (level < 5) {
    block(kit, 'red', [1, BRICK, 1], [1, top, 1]);
    block(kit, 'white', [1.3, 0.7, 1.3], [0.85, top + BRICK, 0.85]);
    block(kit, 'black', [0.68, 0.2, 0.68], [1.16, top + BRICK + 0.7, 1.16]);
    block(kit, 'white', [3, 1, 2], [1.5, top, 2.5]);
    for (const x of [1.7, 3.1]) block(kit, 'glass', [1.2, 0.2, 1.6], [x, top + 1, 2.7], { lit: busy });
  } else {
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
        kit.box('printed', [0.16, 0.06, 0.03], [-0.07, 0.04, wide * STUD + 0.12], { lean: -FRONT, lit: busy });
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

/** Studs along the two edges of a roof that can be seen. They say what all of this will be made of. */
const rim = (kit, wide, at) => studs(kit, 'planning', [wide, wide], at, { name: 'plan', keep: (i, j) => i === wide - 1 || j === wide - 1, ...GLOW });
/** A window of `w` studs by a brick. It stands where `on` puts it. */
const opening = (kit, wall, at, w = 2) => on(kit, wall, at, () => patch(kit, [w * STUD - 0.2, BRICK * PLATE - 0.16], [0, 0.08, 0.02]));

const works = {
  build: factory,
  yard(kit) {
    // A loading lane leading out of the shutter, with two stacks of freight.
    block(kit, 'road', [6, 0.17, 5], [0, 0, 6]);
    for (const x of [1, 4.8]) block(kit, 'yellow', [0.2, 0.22, 5], [x, 0, 6]);
    for (let i = 0; i < 2; i++) {
      const count = kit.pick([1, 2, 3]);
      for (let h = 0; h < count; h++) brick(kit, kit.pick(['red', 'azure', 'yellow']), [2, 1.5, 1], [10, h * 1.5, 10 + i]);
    }
  },
  plan(kit) {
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
};

const shop = {
  build: house,
  yard(kit) {
    // A chequered terrace, with a street table under a parasol.
    const tile = kit.pick(['coral', 'azure', 'sand']);
    for (let x = -1; x < 11; x += 2) for (let z = 7; z < 11; z += 2) {
      if ((x + z) % 4 === 0) block(kit, tile, [2, 0.17, 2], [x, 0, z]);
    }
    kit.group({ at: [6.3, 0, 6.3] }, () => {
      kit.post('white', [0.06, 1.58]);
      kit.post('brown', [0.4, 0.1], [0, 0.48, 0], { sides: 10 });
      kit.cone(tile, [0.89, 0.44], [0, 1.4, 0], { sides: 8 });
      kit.cone('white', [0.43, 0.25], [0, 1.64, 0], { sides: 8 });
    });
  },
  plan(kit) {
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
};

const spaceport = {
  build: rocket,
  yard(kit) {
    const dust = kit.pick(['sand', 'grey', 'coral']);
    block(kit, dust, [12, 0.15, 12], [-1, 0, -1]);
    for (const [x, z, r] of [[1, 8, 1.6], [3, 9.6, 0.9], [8.8, 4, 1.3], [9, 8.8, 1.7]]) {
      round(kit, dust, [r, 0.21], [x, 0, z], { shade: 1.18 });
      round(kit, dust, [r * 0.76, 0.24], [x, 0, z], { shade: 0.78 });
    }
    for (const x of [4, 6]) block(kit, 'road', [0.24, 0.2, 5], [x, 0, 6]);
  },
  plan(kit) {
    planned(kit, [6, 1, 6], [0, 0, 0]);
    kit.group({ at: [3 * STUD, 0, 3 * STUD] }, () => {
      blown(kit, [[0.5, 0.5], [0.87, 0.96], [0.87, 1.92], [0.87, 2.88], [0.87, 3.84], [0.75, 4.2], [0.54, 4.54], [0.35, 4.88], [0, 5.24]], [1, 2, 3, 4, 6], { glass: 'print' });
      for (let i = 0; i < 4; i++) kit.group({ turn: i * TURN }, () => draft(kit, [[0.87, 0.95, 0], [1.62, 0.3, 0], [1.62, 1.05, 0], [0.87, 2.1, 0]]));
      kit.group({ turn: FRONT }, () => {
        for (const y of [1.44, 3.36]) dot(kit, 0.26, [0, y, 0.84]);
      });
    });
  },
};

/** A locomotive on a siding, next to the station clock. */
const station = {
  yard(kit) {
    block(kit, 'slate', [4, 0.14, 12], [2.5, 0, -1]);
    for (let i = -1; i < 11; i++) block(kit, 'brown', [2.8, 0.21, 0.48], [3.1, 0, i + 0.26]);
    for (const x of [3.65, 5.15]) block(kit, 'metal', [0.2, 0.36, 12], [x, 0, -1]);
    block(kit, 'yellow', [0.28, 0.16, 12], [2.1, 0, -1]);
  },
  build(kit, level, busy) {
    const engine = kit.pick(['red', 'blue', 'green']);
    const top = 7 + level * 3;
    block(kit, 'sand', [2.5, top, 3], [0, 0, 0.5]);
    for (let i = 0; i < level; i++) {
      block(kit, 'brown', [2.6, 0.6, 3.1], [-0.05, 2 + i * 3, 0.45]);
      pane(kit, 'left', [1.25, 2.6 + i * 3, 3.5], [1.5, 2.4], { lit: busy });
    }
    for (const wall of ['left', 'right']) on(kit, wall, wall === 'left' ? [1.25, top - 2.5, 3.5] : [2, top - 2.5, 2.5], () => {
      kit.post('black', [0.57, 0.12], [0, 0, 0], { tilt: TURN, sides: 12 });
      kit.post('ivory', [0.48, 0.04], [0, 0, 0.12], { tilt: TURN, sides: 12, lit: busy });
      kit.bar('black', [0, 0.38, 0.18], [0, 0, 0.18], 0.1).bar('black', [0, 0, 0.18], [0.27, 0.1, 0.18], 0.1);
    });
    block(kit, 'ivory', [3, 1, 3.5], [-0.25, top, 0.25]);
    kit.hip(engine, [1.9, 1, 2.2], [0.75, (top + 1) * PLATE, 1.2]);
    round(kit, 'gold', [0.27, 1], [1.25, top + 5, 2]);
    kit.group({ at: [4.5 * STUD, 0.09, 0] }, () => {
      for (const z of [0.66, 1.56, 2.46, 3.36]) wheels(kit, [0, 0, z], 0.4, 0.48);
      kit.box('black', [1.3, 0.28, 3.9], [0, 0.6, 2]);
      kit.box(engine, [1.4, 1.4, 1.3], [0, 0.88, 0.8]);
      kit.window([0.9, 0.68], [0.7, 1.32, 0.8], { turn: TURN, lit: busy });
      brick(kit, 'black', [3, 1, 3], [-1.5, 9.5, -0.2]);
      kit.post(engine, [0.58, 2.22], [0, 1.42, 1.45], { tilt: TURN, sides: 10 });
      for (const z of [1.65, 2.94, 3.62]) kit.post('gold', [0.6, 0.09], [0, 1.42, z], { tilt: TURN, sides: 10 });
      kit.post('black', [0.5, 0.13], [0, 1.42, 3.71], { tilt: TURN, sides: 10 });
      kit.post('ivory', [0.22, 0.06], [0, 1.42, 3.84], { tilt: TURN, lit: busy });
      kit.post('black', [0.22, 0.68, 0.4], [0, 1.94, 3.22], { sides: 8 });
      if (busy) kit.smoke('smoke', [0, 2.62, 3.22], { size: 0.25, height: 1.6, count: 4 });
    });
  },
  plan(kit) {
    planned(kit, [2.5, 16, 3], [0, 0, 0.5]);
    dot(kit, 0.48, [0.75, 3.24, 2.12]);
    draft(kit, [[0, 3.84, 2.1], [0.75, 4.95, 1.2], [1.5, 3.84, 2.1], [1.5, 3.84, 0.3]]);
    planned(kit, [2.5, 10, 2.5], [3.25, 0, 0]);
    kit.group({ at: [2.7, 1.5, 1.5], tilt: TURN }, () => blown(kit, [[0.58, 0], [0.58, 2.2]], [0, 1], { glass: 'print' }));
    planned(kit, [1, 3, 1], [4, 8, 4.8]);
  },
};

/** A tug moored alongside a timber quay. The bridge gains a deck at a time. */
const harbour = {
  yard(kit) {
    block(kit, 'pond', [8, 0.15, 9], [-1, 0, -1]);
    for (let i = -1; i < 9; i++) block(kit, 'soil', [1.96, 0.23, 0.95], [7, 0, i], { shade: i % 2 ? 1.15 : 1 });
    for (let i = -1; i < 7; i++) block(kit, 'soil', [0.95, 0.23, 1.96], [i, 0, 8], { shade: i % 2 ? 1 : 1.15 });
    for (const z of [2.8, 5.4, 7.9]) round(kit, 'brown', [0.34, 1.4], [7.3, 0, z], { sides: 8 });
    for (const [x, z] of [[0, 4], [1.4, 7], [4.7, 7.5], [5.7, 5.1]]) block(kit, 'printed', [1, 0.2, 0.15], [x, 0, z]);
  },
  build(kit, level, busy) {
    const paint = kit.pick(['red', 'blue', 'coral']);
    const decks = 1 + Math.floor(level / 2);
    kit.group({ at: [1.8, 0.04, 1.85], turn: kit.pick([-0.18, 0, 0.15]) }, () => {
      const hull = [[-1.12, -1.84], [1.12, -1.84], [1.12, 1.12], [0, 2.38], [-1.12, 1.12]];
      kit.slab(paint, hull, 0.66);
      kit.slab('black', hull, 0.18, [0, 0.66, 0]);
      kit.slab('ivory', hull, 0.14, [0, 0.84, 0]);
      for (const z of [-1.12, 0, 1.12]) kit.ring('black', [0.28, 0.16], [1.13, 0.55, z], { lean: TURN, sides: 10 });
      for (let i = 0; i < decks; i++) {
        const y = 0.98 + i * 0.88;
        kit.box('white', [1.82, 0.73, 1.66], [0, y, 0.32]);
        for (const x of [-0.52, 0, 0.52]) kit.window([0.38, 0.46], [x, y + 0.17, 1.16], { lit: busy });
        for (const z of [-0.06, 0.68]) kit.window([0.54, 0.46], [0.92, y + 0.17, z], { lit: busy, turn: TURN });
        kit.box(paint, [2, 0.15, 1.84], [0, y + 0.73, 0.32]);
      }
      const roof = 0.98 + decks * 0.88;
      for (const x of level >= 3 ? [-0.47, 0.47] : [0]) {
        kit.post('yellow', [0.38, roof - 0.52], [x, 0.98, -1.14], { sides: 10 });
        kit.post('black', [0.4, 0.4], [x, roof + 0.46, -1.14], { sides: 10 });
        if (busy) kit.smoke('smoke', [x, roof + 0.86, -1.14], { height: 1.9, count: 3, size: 0.28 });
      }
      brick(kit, 'white', [2, 1, 1], [-1, roof / PLATE, 0]);
      const mast = roof + 0.9 + 0.17 * level;
      kit.bar('black', [0, roof, 0.3], [0, mast, 0.3], 0.09);
      kit.box('gold', [1.12, 0.1, 0.1], [0, mast - 0.34, 0.3]);
      kit.ball('ivory', 0.14, [0, mast, 0.3], { detail: 0, lit: busy });
    });
  },
  plan(kit) {
    const hull = [[0.68, 0], [2.92, 0], [2.92, 3], [1.8, 4.2], [0.68, 3], [0.68, 0]];
    for (const y of [0.12, 0.98]) draft(kit, hull.map(([x, z]) => [x, y, z]));
    for (const [x, z] of hull.slice(1, 5)) draft(kit, [[x, 0.12, z], [x, 0.98, z]]);
    planned(kit, [3, 7, 3], [1.5, 4, 2]);
    opening(kit, 'left', [3, 7, 5]);
    for (const x of [1, 3.5]) planned(kit, [1.5, 11, 1.5], [x, 4, 0.25]);
    draft(kit, [[1.8, 2.64, 2], [1.8, 4.1, 2]], [[1.2, 3.8, 2], [2.4, 3.8, 2]]);
  },
};

/** Three turrets at different heights. The drawbridge crosses a bend in the moat. */
const castle = {
  yard(kit) {
    block(kit, 'lawn', [12, 0.14, 12], [-1, 0, -1]);
    block(kit, 'pond', [9, 0.18, 2], [-1, 0, 6]);
    block(kit, 'pond', [2, 0.18, 7], [6, 0, -1]);
    for (let i = 0; i < 4; i++) block(kit, 'soil', [2.2, 0.26, 0.46], [1.9, 0, 6 + i * 0.5]);
    for (const x of [1.9, 4.1]) kit.bar('black', [x * STUD, 1.16, 3.6], [x * STUD, 0.08, 4.8], 0.055);
    for (const z of [8, 9, 10]) block(kit, 'path', [2, 0.2, 0.92], [2, 0, z]);
    for (const [x, z] of [[0, 7.4], [6.3, 6.5], [7.4, 4]]) round(kit, 'meadow', [0.45, 0.24], [x, 0, z], { sides: 8 });
  },
  build(kit, level, busy) {
    const [stone, roof] = kit.pick([['grey', 'blue'], ['sand', 'red'], ['white', 'lilac']]);
    const high = 6 + level * 3;
    // The gatehouse and the wall behind the two front towers.
    block(kit, stone, [4, 7, 5], [1, 0, 1]);
    block(kit, 'slate', [4, 1, 5], [1, 7, 1]);
    for (const x of [1, 2.5, 4]) brick(kit, stone, [1, 2, 1], [x, 8, 5]);
    for (const z of [1, 2.5]) {
      brick(kit, stone, [1, 2, 1], [4, 8, z]);
      kit.window([0.22, 0.64], [3, 0.62, (z + 0.5) * STUD], { turn: TURN, lit: busy });
    }
    on(kit, 'left', [3, 0, 6], () => {
      kit.post('brown', [0.54, 0.1], [0, 0.89, 0], { tilt: TURN, sides: 12 });
      kit.box('brown', [1.04, 0.9, 0.12]);
      for (const x of [-0.28, 0, 0.28]) kit.box('black', [0.06, 1.26, 0.08], [x, 0, 0.09]);
      kit.box('gold', [1.04, 0.13, 0.1], [0, 0.74, 0.11]);
    });
    const left = kit.chance(0.5);
    for (const [x, z, top] of [[1, 5, left ? high - 1 : 8], [5, 4.7, left ? 8 : high - 1], [3, 1.4, high + 1]]) {
      round(kit, stone, [1.17, top], [x, 0, z], { sides: 8 });
      round(kit, 'slate', [1.24, 1.3], [x, 0, z], { sides: 8 });
      for (let y = top - 4; y > 0; y -= 5) {
        kit.group({ at: [x * STUD, y * PLATE, z * STUD], turn: FRONT }, () => kit.window([0.27, 0.56], [0, 0, 0.66], { lit: busy }));
      }
      round(kit, 'ivory', [1.34, 1], [x, top, z], { sides: 8 });
      kit.cone(roof, [0.91, 1.44], [x * STUD, (top + 1) * PLATE, z * STUD], { sides: 8 });
      round(kit, 'gold', [0.25, 1], [x, top + 6.5, z], { sides: 8 });
    }
  },
  plan(kit) {
    planned(kit, [4, 8, 5], [1, 0, 1]);
    for (const [x, z, top] of [[1, 5, 2.16], [5, 4.7, 3.6], [3, 1.4, 4.08]]) {
      kit.group({ at: [x * STUD, 0, z * STUD] }, () => blown(kit, [[0.7, 0], [0.7, top], [0.9, top], [0, top + 1.44]], [0, 2], { sides: 8, glass: 'print' }));
    }
    opening(kit, 'left', [3, 1, 6]);
  },
};

/** A glasshouse growing a giant daisy. Its petals are round one-stud plates. */
const nursery = {
  yard(kit) {
    const petals = kit.pick(['flower.0', 'lilac', 'flower.2']);
    block(kit, 'lawn', [12, 0.14, 12], [-1, 0, -1]);
    for (let i = 0; i < 5; i++) block(kit, 'sand', [1.9, 0.2, 0.88], [3 + i % 2, 0, 6 + i]);
    for (const x of [-1, 9]) {
      block(kit, 'soil', [2, 0.58, 3], [x, 0, 6]);
      studs(kit, 'leaf', [2, 3], [x, 0.58, 6]);
      for (let i = 0; i < 3; i++) round(kit, i % 2 ? 'white' : petals, [0.38, 0.68], [x + 0.5 + i % 2, 1, 6.5 + i], { sides: 6 });
    }
  },
  build(kit, level, busy) {
    const petals = kit.pick(['flower.0', 'lilac', 'flower.2']);
    const height = 2.24 + level * 0.62;
    const eaves = 1.1 + level * 0.24;
    block(kit, 'green', [4, 2, 4], [2, 0, 2]);
    pane(kit, 'left', [4, 2, 6], [4, eaves / PLATE - 2], { lit: busy });
    pane(kit, 'right', [4, 2, 6], [4, eaves / PLATE - 2], { lit: busy });
    kit.gable('glass', [2.52, 0.82, 2.55], [2.4, eaves, 2.4]);
    for (const x of [1.14, 1.98, 2.82, 3.66]) kit.gable('white', [0.1, 0.88, 2.6], [x, eaves, 2.4]);
    brick(kit, 'white', [4, 0.65, 0.5], [2, (eaves + 0.78) / PLATE, 3.75]);
    round(kit, 'coral', [1.14, 4, 1.45], [0.4, 0, 3.5]);
    round(kit, 'brown', [1.52, 1], [0.4, 4, 3.5]);
    kit.group({ at: [0.24, 0, 2.1], turn: kit.random(0.45, 1.04) }, () => {
      kit.post('green', [0.16, height - 1.2], [0, 1.2, 0]);
      for (const side of [-1, 1]) kit.post('leaf', [0.22, 0.96, 0.06], [0, 1.24, 0], { lean: side * 1.1 });
      kit.group({ at: [0, height, 0], tilt: 1 }, () => {
        for (let i = 0; i < 8; i++) kit.post(petals, [0.43, 0.26], spot(i * FRONT, 0.88), { sides: 8 });
        kit.post('yellow', [0.65, 0.38], [0, 0, 0], { sides: 12 });
        kit.post('brown', [0.36, 0.14], [0, 0.38, 0], { sides: 10 });
      });
    });
  },
  plan(kit) {
    planned(kit, [4, 8, 4], [2, 0, 2]);
    gabled(kit, [2.52, 0.82, 2.55], [2.4, 1.92, 2.4], { glass: 'print' });
    kit.group({ at: [0.24, 0, 2.1], turn: FRONT }, () => {
      blown(kit, [[0.68, 0], [0.86, 1.2]], [0, 1], { glass: 'print' });
      draft(kit, [[0, 1.2, 0], [0, 4.1, 0]]);
      dot(kit, 0.56, [0, 4.1, 0.12]);
      for (let i = 0; i < 8; i++) dot(kit, 0.36, [0.91 * Math.cos(i * FRONT), 4.1 + 0.91 * Math.sin(i * FRONT), 0]);
    });
  },
};

/** A wheel over the bullseye of the fairground, with eight little cars. */
const fair = {
  yard(kit) {
    const stripe = kit.pick(['coral', 'azure', 'lilac']);
    for (const [i, radius] of [6, 5.3, 4.6, 3.9].entries()) {
      round(kit, i % 2 ? 'ivory' : stripe, [radius, 0.12 + i * 0.04], [5, 0, 5], { sides: 20 });
    }
  },
  build(kit, level, busy) {
    const frame = kit.pick(['red', 'blue', 'green']);
    const radius = 1.28 + level * 0.22;
    const axle = radius + 0.65 + level * 0.12;
    kit.group({ at: [1.72, 0, 1.72], turn: FRONT + kit.pick([-0.22, 0.15]) }, () => {
      for (const side of [-1, 1]) {
        for (const x of [-1.2, 1.2]) {
          kit.box('slate', [0.52, 0.3, 0.72], [x, 0, side]);
          kit.bar(frame, [x, 0.3, side], [0, axle, side * 0.54], 0.24);
        }
        kit.ring(frame, [radius, 0.16], [0, axle, side * 0.32], { tilt: TURN, sides: 16 });
      }
      for (let i = 0; i < 8; i++) {
        const x = Math.cos(i * FRONT) * radius;
        const y = axle + Math.sin(i * FRONT) * radius;
        kit.bar('white', [0, axle, 0], [x, y, 0], 0.13);
        kit.box(['blue', 'yellow', 'green', 'red'][i % 4], [0.72, 0.42, 0.74], [x, y - 0.29, 0]);
        kit.box('ivory', [0.56, 0.22, 0.68], [x, y + 0.13, 0], { lit: busy });
        kit.post('gold', [0.14, 0.08], [x, y, 0.37], { tilt: TURN, sides: 8 });
      }
      kit.post('gold', [0.45, 1.36], [0, axle, -0.68], { tilt: TURN, sides: 12 });
      kit.post(frame, [0.25, 0.14], [0, axle, 0.68], { tilt: TURN, sides: 10 });
    });
  },
  plan(kit) {
    kit.group({ at: [1.72, 0, 1.72], turn: FRONT }, () => {
      draft(kit, [[-1.2, 0, 1], [0, 2.8, 0.54], [1.2, 0, 1]]);
      kit.ring('planning', [1.8, 0.14], [0, 2.8, 0], { tilt: TURN, ...GLOW });
      for (let i = 0; i < 8; i++) {
        const point = [1.8 * Math.cos(i * FRONT), 2.8 + 1.8 * Math.sin(i * FRONT), 0];
        draft(kit, [[0, 2.8, 0], point]);
        dot(kit, 0.28, point);
      }
    });
  },
};

/** A brass telescope over a domed star theatre, powered by two solar arrays. */
const observatory = {
  yard(kit) {
    block(kit, 'road', [12, 0.15, 12], [-1, 0, -1]);
    kit.ring('gold', [3.2, 0.08], [3, 0.04, 3], { sides: 24 });
    for (const x of [1.06, 4.96]) {
      kit.post('grey', [0.12, 0.54], [x, 0, 5.1]);
      kit.group({ at: [x, 0.54, 5.1], tilt: 0.46 }, () => {
        kit.box('white', [1.82, 0.12, 1.18]);
        for (const i of [-1, 0, 1]) for (const j of [-1, 1]) kit.box('blue', [0.51, 0.04, 0.47], [i * 0.57, 0.12, j * 0.27]);
      });
    }
  },
  build(kit, level, busy) {
    const paint = kit.pick(['blue', 'lilac', 'azure']);
    const top = 3 + 3 * level;
    round(kit, 'slate', [3.12, 1], [3, 0, 3]);
    round(kit, 'white', [2.7, top - 1], [3, 1, 3]);
    for (let y = 1; y < top - 2; y += 3) {
      round(kit, paint, [2.78, 0.6], [3, y, 3]);
      for (let i = -1; i <= 4; i++) kit.group({ at: [1.8, y * PLATE, 1.8], turn: i * TAU / 12 }, () => {
        kit.window([0.53, 0.36], [0, 0.22, 1.58], { lit: busy });
      });
    }
    round(kit, 'gold', [3, 0.75], [3, top, 3]);
    kit.group({ at: [1.8, (top + 0.75) * PLATE, 1.8], turn: kit.pick([-0.24, 1.8]) }, () => {
      kit.dome(paint, [1.72, 1.36], [0, 0, 0], { sides: 12, detail: 4 });
      kit.group({ at: [0, 0.2, 0], tilt: 0.93 }, () => {
        kit.post('black', [0.65, 0.42], [0, 1, 0], { sides: 10 });
        kit.post('ivory', [0.39, 1.36], [0, 1.42, 0], { sides: 10 });
        kit.post('gold', [0.5, 0.34], [0, 2.78, 0], { sides: 10 });
        kit.post('black', [0.38, 0.07], [0, 3.12, 0], { sides: 10 });
        kit.post('glass', [0.27, 0.04], [0, 3.19, 0], { sides: 10 });
      });
    });
  },
  plan(kit) {
    kit.group({ at: [1.8, 0, 1.8] }, () => {
      blown(kit, [[1.62, 0], [1.62, 3], [1.72, 3], [1.4, 3.8], [0.9, 4.16], [0, 4.36]], [0, 2, 3], { glass: 'print' });
      kit.group({ at: [0, 3.2, 0], turn: -0.24, tilt: 0.93 }, () => blown(kit, [[0.4, 1.1], [0.4, 3.1]], [1], { glass: 'print' }));
    });
  },
};

// Agents uses the original, compact build in each family, without its yard.
export const halls = [[works, station, harbour], [shop, castle, nursery], [spaceport, fair, observatory]];

/** How high the highest hall of every level reaches, without the chimneys. A crane has to swing over it. */
export const tops = [3.3, 4.2, 5.2, 6.2, 7.2];
