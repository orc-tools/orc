// The nine sets that stand on show in Old Town, one for each of the first nine
// runs that merge today. They are about one wide and face +z.
import { spot, TAU, TURN, upright } from './bricks.js';
import { wheels } from './traffic.js';

/** Everyone has built this one. */
export function duck(kit) {
  kit.box('yellow', [0.62, 0.3, 0.92], [0, 0.06, 0]);
  kit.wedge('yellow', [0.62, 0.3, 0.36], [0, 0.36, -0.28]);
  kit.box('yellow', [0.5, 0.5, 0.46], [0, 0.36, 0.22]);
  kit.post('yellow', [0.16, 0.1], [0, 0.86, 0.22], { sides: 8 });
  kit.box('orange', [0.34, 0.11, 0.26], [0, 0.5, 0.54]);
  for (const side of [-1, 1]) kit.box('black', [0.03, 0.1, 0.1], [side * 0.25, 0.66, 0.3]);
}

const sets = [
  duck,
  // The space ship from the shelf in the workshop.
  kit => {
    kit.slab('blue', [[-0.52, -0.5], [0.52, -0.5], [0.3, 0.12], [0.1, 0.6], [-0.1, 0.6], [-0.3, 0.12]], 0.14, [0, 0.24, 0]);
    kit.box('white', [0.36, 0.2, 0.7], [0, 0.36, -0.14]);
    kit.wedge('yellow', [0.3, 0.2, 0.34], [0, 0.38, 0.34]);
    for (const side of [-1, 1]) kit.post('grey', [0.1, 0.34], [side * 0.3, 0.42, -0.62], { tilt: TURN, sides: 8 }).box('blue', [0.07, 0.4, 0.26], [side * 0.48, 0.34, -0.36]);
    kit.post('grey', [0.1, 0.26], [0, 0, 0], { sides: 8 });
  },
  // A castle.
  kit => {
    kit.box('grey', [0.76, 0.42, 0.76]);
    for (const [x, z] of [[-0.36, 0.36], [0.36, 0.36], [0.36, -0.36]]) kit.post('grey', [0.17, 0.7], [x, 0, z], { sides: 8, shade: 1.1 }).cone('red', [0.21, 0.34], [x, 0.7, z], { sides: 8 });
    kit.box('grey', [0.4, 0.4, 0.4], [-0.08, 0.42, -0.08], { shade: 1.12 });
    kit.box('black', [0.22, 0.3, 0.02], [0, 0, 0.39]);
    kit.flag('yellow', [0.34, 0.2], [-0.08, 0.96, -0.08], { turn: 0.6 }).bar('black', [-0.08, 0.8, -0.08], [-0.08, 1.18, -0.08], 0.035);
  },
  // A sailing boat.
  kit => {
    kit.slab('red', [[-0.18, -0.5], [0.18, -0.5], [0.26, 0.1], [0, 0.6], [-0.26, 0.1]], 0.24);
    kit.bar('brown', [0, 0.2, 0], [0, 1.2, 0], 0.06);
    upright(kit, 'white', [[0, 0.32], [0.62, 0.32], [0, 1.14]], 0.04, [0.02, 0, 0.04], { turn: TURN });
    upright(kit, 'yellow', [[-0.42, 0.32], [0, 0.32], [0, 0.96]], 0.04, [0.02, 0, 0.1], { turn: TURN });
  },
  // A heart.
  kit => {
    kit.group({ at: [0, 0.08, -0.1] }, () => {
      upright(kit, 'red', [[-0.46, 0.5], [0, 0], [0.46, 0.5], [0.42, 0.62], [-0.42, 0.62]], 0.22);
      for (const side of [-1, 1]) upright(kit, 'red', [[side * 0.23 - 0.22, 0.6], [side * 0.23 + 0.22, 0.6], [side * 0.23 + 0.18, 0.8], [side * 0.23 - 0.18, 0.8]], 0.22);
    });
  },
  // A car.
  kit => {
    for (const z of [-0.32, 0.32]) wheels(kit, [0, 0, z], 0.17, 0.24);
    kit.box('green', [0.5, 0.2, 1.06], [0, 0.14, 0]);
    kit.box('white', [0.46, 0.22, 0.5], [0, 0.34, -0.1]);
    kit.box('glass', [0.5, 0.16, 0.36], [0, 0.36, -0.1]);
  },
  // A flower in its pot.
  kit => {
    kit.post('coral', [0.2, 0.3, 0.28], [0, 0, 0], { sides: 8 });
    kit.bar('green', [0, 0.28, 0], [0, 0.8, 0], 0.07);
    kit.group({ at: [0, 0.86, 0.02], tilt: TURN - 0.5 }, () => {
      for (let i = 0; i < 6; i++) kit.post('lilac', [0.15, 0.08], spot(i * (TAU / 6), 0.22), { sides: 7 });
      kit.post('yellow', [0.14, 0.13], [0, 0, 0], { sides: 8 });
    });
  },
  // A robot.
  kit => {
    for (const side of [-1, 1]) {
      kit.box('black', [0.16, 0.24, 0.26], [side * 0.14, 0, 0]).box('orange', [0.12, 0.36, 0.16], [side * 0.36, 0.28, 0]);
      kit.box('prompt', [0.09, 0.09, 0.03], [side * 0.1, 0.82, 0.17], { glow: 0.7 });
    }
    kit.box('azure', [0.56, 0.44, 0.38], [0, 0.24, 0]);
    kit.box('white', [0.42, 0.3, 0.34], [0, 0.7, 0]);
    kit.bar('black', [0, 1, 0], [0, 1.16, 0], 0.04).ball('red', 0.06, [0, 1.18, 0], { detail: 0 });
  },
  // A cup.
  kit => {
    kit.box('black', [0.44, 0.14, 0.44]);
    kit.spun('gold', [[0.17, 0.14], [0.06, 0.24], [0.06, 0.44], [0.26, 0.6], [0.34, 0.98], [0.28, 0.98], [0.2, 0.7]], [0, 0, 0], { sides: 10, glow: 0.2 });
    for (const side of [-1, 1]) kit.ring('gold', [0.15, 0.06], [side * 0.36, 0.76, 0], { tilt: TURN, sides: 8 });
  },
];

/** A finished set on its stand, with a golden plate at the front. */
export function onShow(kit, index) {
  kit.box('slate', [1.02, 0.08, 1.02]);
  kit.box('white', [0.92, 0.2, 0.92], [0, 0.08, 0]);
  kit.box('gold', [0.42, 0.1, 0.03], [0, 0.13, 0.46], { lit: 'light' });
  kit.group({ at: [0, 0.28, 0], scale: 0.86 }, () => sets[index % sets.length](kit));
  kit.light('light', 1.1, [0, 0.5, 0.6], { strength: 0.7, day: 0 });
}
