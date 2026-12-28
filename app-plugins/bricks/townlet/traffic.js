// What drives through town, and the plane on its airfield.
// Everything faces +z and is less than 1.4 wide, so that it fits between two plots.
import { block, brick, hazard, TURN, upright, WHOLE } from './bricks.js';
import { orc } from './folk.js';

/** The street lies this far below the plots. */
export const STREET = -0.83;

/** Two wheels on an axle. They stand on `at`, this far from its middle. */
export function wheels(kit, [x, y, z], radius, apart) {
  for (const side of [-1, 1]) {
    kit.post('black', [radius, 0.2], [x + side * apart, y + radius, z], { lean: side * -TURN, sides: 10 });
    kit.post('yellow', [radius * 0.52, 0.22], [x + side * apart, y + radius, z], { lean: side * -TURN, sides: 8 });
  }
}

const headlights = (kit, y, z) => {
  for (const side of [-0.28, 0.28]) kit.box('light', [0.14, 0.12, 0.06], [side, y, z], { lit: true });
  kit.light('light', 2.4, [0, y, z + 0.8], { strength: 0.8, day: 0 });
};

export const cars = [
  // The red rover, with an orc at the wheel.
  kit => {
    for (const z of [-0.7, 0.7]) wheels(kit, [0, STREET, z], 0.32, 0.42);
    block(kit, 'blue', [1.7, 1, 4], [-0.85, -2.2, -2]);
    brick(kit, 'red', [2, 1.6, 1], [-1, -1.2, 1], WHOLE);
    brick(kit, 'red', [2, 1.8, 1], [-1, -1.2, -2], WHOLE);
    kit.box('glass', [1, 0.34, 0.06], [0, 0.05, 0.54], { tilt: -0.3 });
    kit.group({ at: [0, -0.34, -0.1], scale: 0.95 }, () => orc(kit, { shirt: 'yellow', hat: 'helmet' }));
    headlights(kit, -0.24, 1.2);
  },
  // The bus.
  kit => {
    for (const z of [-0.8, 0.8]) wheels(kit, [0, STREET, z], 0.26, 0.42);
    kit.box('yellow', [1.12, 0.4, 2.96], [0, -0.68, 0]);
    kit.box('glass', [1.06, 0.36, 2.86], [0, -0.28, 0], { lit: true });
    for (const z of [-1.4, -0.7, 0, 0.7, 1.4]) kit.box('yellow', [1.12, 0.37, 0.12], [0, -0.28, z]);
    brick(kit, 'white', [2, 0.6, 5], [-1, 0.35, -2.5], WHOLE);
    headlights(kit, -0.6, 1.49);
  },
  // Coffee, on its way to whoever needs it.
  kit => {
    for (const z of [-0.6, 0.72]) wheels(kit, [0, STREET, z], 0.25, 0.42);
    kit.box('white', [0.96, 0.9, 1.5], [0, -0.7, -0.3]);
    kit.box('azure', [0.96, 0.46, 0.8], [0, -0.7, 0.8]);
    kit.box('glass', [0.86, 0.36, 0.5], [0, -0.26, 0.62], { lit: true });
    kit.box('brown', [1, 0.12, 1.1], [0, -0.42, -0.35]);
    for (let i = 0; i < 5; i++) kit.box(i % 2 ? 'white' : 'red', [1.3, 0.1, 0.3], [0, 0.12, i * 0.3 - 0.9]);
    kit.post('white', [0.24, 0.42, 0.3], [0, 0.22, -0.3], { sides: 10 });
    kit.post('brown', [0.26, 0.05], [0, 0.6, -0.3], { sides: 10 });
    kit.smoke('smoke', [0, 0.68, -0.3], { size: 0.13, height: 0.8, count: 3, speed: 0.2 });
    headlights(kit, -0.5, 1.2);
  },
];

/** The lorry of the clearing crew. `load` draws what lies on it, on a floor of 1 by 1.5. */
export function lorry(kit, load) {
  for (const z of [-1.15, -0.45, 1.05]) wheels(kit, [0, STREET, z], 0.27, 0.44);
  kit.box('black', [0.8, 0.14, 3.1], [0, -0.52, 0]);
  // The cab, with a light on its roof.
  kit.box('orange', [1.04, 0.42, 0.92], [0, -0.42, 1.1]);
  kit.box('glass', [0.98, 0.38, 0.72], [0, 0, 1.02], { lit: true });
  for (const [x, z] of [[-0.48, 1.36], [0.48, 1.36], [0.48, 0.7], [-0.48, 0.7]]) kit.box('orange', [0.09, 0.4, 0.09], [x, 0, z]);
  kit.box('orange', [1.04, 0.14, 0.86], [0, 0.38, 1.04]);
  kit.post('light', [0.13, 0.17], [0, 0.52, 1.04], { sides: 8, glow: 1, blink: 0.6 });
  headlights(kit, -0.32, 1.56);
  kit.light('light', 2, [0, 0.6, 1], { strength: 0.6, halo: 0.6, day: 0.2 });
  // The bed.
  kit.box('grey', [1.16, 0.1, 1.94], [0, -0.38, -0.44]);
  for (const side of [-1, 1]) {
    kit.box('grey', [0.08, 0.36, 1.94], [side * 0.56, -0.3, -0.44], { shade: 1.08 });
    kit.group({ at: [side * 0.6, 0, -0.44], turn: side * TURN }, () => hazard(kit, 1.94, 0.2, [0, -0.22, 0], 0.03));
  }
  for (const z of [-1.39, 0.5]) kit.box('grey', [1.12, 0.36, 0.08], [0, -0.3, z], { shade: 1.08 });
  kit.group({ at: [0, -0.28, -0.44] }, () => load(kit));
}

/** The small plane. Whoever parks it adds the wheels. */
export function plane(kit) {
  brick(kit, 'blue', [1, 1.6, 4], [-0.5, 0, -2.2], WHOLE);
  brick(kit, 'yellow', [5, 0.8, 1], [-2.5, 1.6, -0.1], WHOLE);
  kit.box('white', [1.4, 0.12, 0.5], [0, 0.18, -1.15]);
  upright(kit, 'red', [[-0.3, 0], [0.24, 0], [-0.08, 0.6], [-0.3, 0.6]], 0.12, [0.06, 0.36, -1.1], { turn: -TURN });
  kit.box('glass', [0.4, 0.26, 0.36], [0, 0.38, 0.72]);
  kit.post('red', [0.2, 0.3], [0, 0.2, 1.05], { tilt: TURN, sides: 8 });
  kit.box('black', [1.1, 0.12, 0.05], [0, 0.14, 1.38]);
  for (const side of [-1, 1]) kit.ball(side > 0 ? 'green' : 'red', 0.09, [side * 1.5, 0.5, 0.24], { detail: 0, glow: 1, blink: 0.5 });
}
