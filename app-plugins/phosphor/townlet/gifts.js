// What a run that merged leaves in Old Town: something from the desk of a
// hacker. Each is about one wide and looks to +z.
import { blob, block, disc, dots, drum, FAINT, front, key, monitor, SIGNS, spike, TURN, wire } from './craft.js';
import { floppy } from './things.js';

/** Somebody to explain the bug to. It listens. */
function duck(kit) {
  // It looks to one side, or its tail would stand on its head like a hat.
  kit.group({ turn: -0.75 }, () => {
    blob(kit, 'gold', [0.34, 0.26, 0.44], [0, 0.27, -0.06]);
    spike(kit, 'gold', [0.15, 0.3, 0.11], [0, 0.34, -0.38], { tilt: -0.9 });
    for (const side of [-1, 1]) blob(kit, 'gold', [0.09, 0.15, 0.24], [side * 0.31, 0.32, -0.08]);
    blob(kit, 'gold', [0.26, 0.26, 0.26], [0, 0.74, 0.16]);
    spike(kit, 'vest', [0.13, 0.28, 0.06], [0, 0.7, 0.36], { tilt: TURN - 0.1 });
    for (const side of [-1, 1]) kit.ball('tube', 0.05, [side * 0.12, 0.82, 0.37], { smooth: true });
  });
}

function mug(kit) {
  drum(kit, 'wall', [0.31, 0.64], [0, 0, 0], { sides: 14 });
  kit.post('tube', [0.26, 0.02], [0, 0.64, 0], { sides: 14 });
  wire(kit, 'pen', [[[0.3, 0.52, 0], [0.54, 0.5, 0], [0.56, 0.24, 0], [0.3, 0.14, 0]]], 0.09, { glow: 1 });
  dots(kit, 'pen', SIGNS.prompt, 0.06, [0, 0.18, 0.325], { glow: 1 });
  kit.smoke(FAINT, [0, 0.7, 0], { size: 0.07, height: 0.8, count: 3, speed: 0.14 });
}

function joystick(kit) {
  block(kit, 'wall', [0.84, 0.24, 0.84]);
  kit.group({ at: [0, 0.22, 0], lean: -0.22, tilt: 0.12 }, () => {
    drum(kit, 'roof', [0.09, 0.5], [0, 0, 0], { sides: 8 });
    blob(kit, 'gold', [0.17, 0.17, 0.17], [0, 0.6, 0]);
  });
  kit.post('gold', [0.1, 0.08], [-0.26, 0.24, 0.26], { sides: 10 });
}

function cassette(kit) {
  kit.group({ at: [0, 0.02, 0], tilt: -0.16 }, () => {
    block(kit, 'roof', [1.04, 0.68, 0.16]);
    front(kit, 'ground', [0.86, 0.4], [0, 0.2, 0.085]);
    front(kit, 'tube', [0.6, 0.18], [0, 0.26, 0.09]);
    for (const x of [-0.2, 0.2]) kit.group({ at: [x, 0.35, 0.1] }, () => disc(kit, 'pen', [0.035, 0.075], [0, 0, 0], { glow: 1 }, 10));
    front(kit, 'gold', [0.86, 0.05], [0, 0.55, 0.09]);
  });
}

function mouse(kit) {
  blob(kit, 'wall', [0.33, 0.22, 0.47], [0, 0.14, 0.04]);
  wire(kit, 'pen', [[[-0.31, 0.25, 0.14], [0, 0.375, 0.14], [0.31, 0.25, 0.14]], [[0, 0.375, 0.14], [0, 0.28, 0.42]]], 0.035, { glow: 1 });
  wire(kit, 'pen', [[[0, 0.14, -0.42], [0.1, 0.05, -0.62], [0.42, 0.04, -0.6], [0.5, 0.04, -0.2]]], 0.05, { glow: 1 });
}

/** The manuals. Somebody has read them. */
function manuals(kit) {
  [['roof', 0.92, 0.1], ['wall', 0.84, -0.16], ['roof', 0.88, 0.24]].forEach(([color, wide, turn], i) => {
    kit.group({ at: [0, i * 0.2, 0], turn }, () => {
      block(kit, color, [wide, 0.18, 0.66]);
      front(kit, 'ground', [wide - 0.1, 0.1], [0.02, 0.04, 0.335]);
      front(kit, 'gold', [0.08, 0.18], [wide * -0.36, 0, 0.34]);
    });
  });
}

/** A terminal that learned to walk. */
function walker(kit) {
  for (const side of [-1, 1]) wire(kit, 'pen', [[[side * 0.18, 0.4, 0], [side * 0.22, 0.05, side * 0.06], [side * 0.24, 0.05, 0.2 + side * 0.06]]], 0.08, { glow: 1 });
  monitor(kit, [0.86, 0.68, 0.6], [0, 0.38, 0], true, { rows: ['#   #', '#   #', '     ', '#   #', ' ### '] });
}

const enter = kit => key(kit, 'gold', [0.9, 0.5], [0, 0, 0], { sign: SIGNS.enter, turn: 0.2 });
const disk = kit => floppy(kit, 'hood', 0.96, [0, 0.02, 0], { tilt: -0.2, sign: SIGNS.hash, ink: 'pen' });

const gifts = [duck, disk, mug, walker, joystick, enter, cassette, mouse, manuals];

export function keepsake(kit, { index }) {
  drum(kit, 'roof', [0.64, 0.08], [0, 0, 0], { sides: 12 });
  kit.group({ at: [0, 0.08, 0] }, () => gifts[index % gifts.length](kit));
}
