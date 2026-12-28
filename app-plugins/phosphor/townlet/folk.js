// The hackers of the green screen: a crew in hoods, and Gary and Sheila, who
// share one keyboard. Everybody looks to +z.
import { blob, block, disc, dots, FAINT, front, geometry, SIGNS, spike, wire } from './craft.js';

// ── The crew ─────────────────────────────────────────────────────────────────────────────────────

const smooth = { smooth: true, detail: 1 };
/** An ear without lines on it. It points up. */
const EAR = geometry('ear', () => [[-0.5, 0.2], [0.5, 0.2], [0, -0.3]].map(([x, z], i, all) => {
  const [nx, nz] = all[(i + 1) % 3];
  return [[x, 0, z], [nx, 0, nz], [0, 1, 0]];
}));

/** Somebody in a hood, one tall. All that shows of the face is a visor. */
function hacker(kit, hood) {
  const cloth = { ...smooth, glow: 0.24 };
  for (const side of [-1, 1]) {
    kit.ball('tube', [0.1, 0.07, 0.14], [side * 0.11, 0.06, 0.04], smooth);
    kit.ball(hood, [0.09, 0.15, 0.1], [side * 0.24, 0.38, 0.08], cloth);
    kit.ball('face', 0.065, [side * 0.24, 0.27, 0.17], smooth);
    kit.group({ at: [side * 0.18, 0.74, -0.02], lean: side * -1.15, scale: [0.18, 0.34, 0.16] }, () => kit.mesh('face', EAR));
  }
  kit.ball(hood, [0.22, 0.27, 0.19], [0, 0.35, 0], cloth);
  kit.ball(hood, [0.25, 0.25, 0.24], [0, 0.75, -0.02], cloth);
  kit.ball('face', [0.19, 0.18, 0.14], [0, 0.72, 0.13], smooth);
  kit.box('tube', [0.31, 0.11, 0.07], [0, 0.72, 0.22]);
  for (const side of [-1, 1]) {
    front(kit, 'text', [0.05, 0.06], [side * 0.075, 0.745, 0.262], { glow: 1 });
    front(kit, 'text', [0.035, 0.07], [side * 0.08, 0.61, 0.268]);
  }
}

/** Whoever works in town. `index` tells three kinds of crew from each other. */
export function worker(kit, { role, index }) {
  if (role === 'clearer') {
    hacker(kit, 'vest');
    // A broom.
    kit.box(FAINT, [0.045, 1, 0.045], [0.31, 0.06, 0.2]);
    kit.box('gold', [0.26, 0.16, 0.1], [0.31, 0, 0.2]);
    return;
  }
  if (role === 'reviewer') {
    hacker(kit, 'reviewing');
    kit.box('pen', [0.05, 0.24, 0.05], [0.29, 0.26, 0.2]);
    kit.group({ at: [0.29, 0.64, 0.22], scale: 0.17 }, () => disc(kit, 'reviewing', [0.66, 1], [0, 0, 0], { glow: 1 }, 10));
    return;
  }
  hacker(kit, 'crew');
  if (index === 0) {
    // A computer that folds.
    kit.box('wall', [0.4, 0.03, 0.22], [0, 0.31, 0.28]);
    kit.box('wall', [0.4, 0.26, 0.03], [0, 0.32, 0.4], { tilt: 0.3 });
    kit.box('glow', [0.33, 0.19, 0.02], [0, 0.35, 0.385], { tilt: 0.3, glow: 0.9 });
  }
  if (index === 1) {
    kit.box('pen', [0.32, 0.32, 0.05], [0, 0.2, 0.26]);
    front(kit, 'ground', [0.24, 0.14], [0, 0.22, 0.29]);
  }
  if (index === 2) {
    // A braid, and coffee.
    [[0.13, 0.56, 0.2], [0.17, 0.46, 0.22], [0.15, 0.37, 0.23]].forEach((at, i) => kit.ball('hair', 0.06 - i * 0.008, at, smooth));
    kit.post('ground', [0.07, 0.13], [-0.26, 0.26, 0.24], { sides: 6 });
  }
}

// ── Gary and Sheila ──────────────────────────────────────────────────────────────────────────────

/** A head with a visor, 1.2 tall. Its neck is at y = 0. */
function face(kit, sheila) {
  const cloth = sheila ? 'hair' : 'hood';
  blob(kit, cloth, [0.64, 0.62, 0.56], [0, 0.6, -0.12]);
  for (const side of [-1, 1]) {
    spike(kit, 'face', [0.21, 0.74, 0.11], [side * 0.44, 0.54, 0.02], { lean: side * -1.16 });
    kit.group({ at: [side * 0.5, 0.545, 0.1], lean: side * -1.16, scale: [0.17, 0.46, 0.12] }, () => kit.mesh('hood', EAR));
  }
  blob(kit, 'face', [0.52, 0.5, 0.42], [0, 0.55, 0.12]);
  blob(kit, 'face', [0.4, 0.27, 0.28], [0, 0.3, 0.3]);
  // The visor covers the seam between the two of them.
  for (const side of [-1, 1]) {
    kit.group({ at: [side * 0.225, 0.5, 0.5], turn: side * 0.26 }, () => {
      block(kit, 'tube', [0.4, 0.27, 0.1]);
      front(kit, 'text', [0.075, 0.14], [0.02, 0.07, 0.055], { glow: 1 });
      front(kit, 'glow', [0.3, 0.03], [0, 0.03, 0.055], { glow: 1 });
    });
    kit.group({ at: [side * 0.24, 0.84, 0.5], lean: side * (sheila ? 0.1 : 0.24) }, () => kit.box('pen', [0.32, sheila ? 0.05 : 0.09, 0.06], [0, 0, 0], { glow: 1 }));
    spike(kit, 'ivory', [0.06, sheila ? 0.19 : 0.27], [side * 0.21, 0.19, 0.55], { lean: side * -0.12 });
  }
  spike(kit, 'face', [0.09, 0.18, 0.1], [0, 0.36, 0.54]);
  wire(kit, 'pen', [[[-0.27, 0.27, 0.51], [-0.13, 0.19, 0.57], [0.13, 0.19, 0.57], [0.27, 0.27, 0.51]]], 0.045, { glow: 1 });
}

/** Sheila's fringe, her braids, and the gold in her ears. */
function sheilasHair(kit) {
  blob(kit, 'hair', [0.36, 0.17, 0.2], [-0.16, 1.02, 0.28], { lean: 0.42 });
  blob(kit, 'hair', [0.27, 0.15, 0.18], [0.3, 0.98, 0.26], { lean: -0.6 });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) blob(kit, 'hair', [0.14, 0.13, 0.13], [side * (0.55 + (i % 2) * 0.05), 0.28 - i * 0.18, 0.24]);
    kit.box('gold', [0.2, 0.09, 0.2], [side * 0.57, -0.42, 0.24], { lit: 'gold' });
    kit.group({ at: [side * 0.72, 0.42, 0.14] }, () => disc(kit, 'gold', [0.06, 0.12], [0, 0, 0], { glow: 1 }, 10));
  }
}

/** Gary's hood, with a line around its opening, and what ties it. */
function garysHood(kit) {
  wire(kit, 'pen', [Array.from({ length: 13 }, (_, i) => {
    const angle = -0.5 + (i / 12) * (Math.PI + 1);
    return [Math.cos(angle) * 0.57, 0.58 + Math.sin(angle) * 0.56, 0.16];
  })], 0.06, { glow: 1 });
  for (const side of [-1, 1]) kit.group({ at: [side * 0.2, -0.36, 0.42] }, () => {
    kit.box('ivory', [0.045, 0.34, 0.045]);
    kit.box('gold', [0.08, 0.1, 0.08], [0, -0.06, 0], { lit: 'gold' });
  });
}

/** Gary or Sheila, 2.2 tall, with both hands on a keyboard that lies at +z, `reach` away and `high`. */
export function typist(kit, sheila, [high, reach]) {
  const coat = sheila ? 'coat' : 'hood';
  blob(kit, coat, [0.56, 0.68, 0.44], [0, 0.64, 0]);
  dots(kit, 'pen', sheila ? SIGNS.semicolon : SIGNS.prompt, sheila ? 0.05 : 0.06, [0, 0.46, 0.45], { glow: 1 });
  for (const side of [-1, 1]) {
    // Shoulder, elbow and wrist.
    const arm = [[side * 0.44, 0.98, 0.02], [side * 0.72, 0.68, reach * 0.42], [side * 0.36, high + 0.12, reach]];
    arm.slice(1).forEach((to, i) => kit.bar(coat, arm[i], to, 0.27, { sides: 8 }));
    wire(kit, 'pen', [arm.map(([x, y, z]) => [x + side * 0.13, y - 0.02, z])], 0.05, { glow: 1 });
  }
  // The hands take turns.
  kit.moving({ at: [0, high + 0.12, reach + 0.06] }, hands => {
    for (const side of [-1, 1]) {
      blob(hands, 'face', [0.15, 0.11, 0.17], [side * 0.35, 0, 0]);
      for (let i = -1; i < 2; i++) hands.ball('face', [0.045, 0.05, 0.09], [side * 0.35 + i * 0.09, -0.03, 0.16], smooth);
    }
  }, (hands, t) => {
    hands.rotation.z = Math.sin(t * (sheila ? 2.6 : 2.2)) * 0.13;
  });
  kit.moving({ at: [0, 1.12, 0.04] }, head => {
    face(head, sheila);
    (sheila ? sheilasHair : garysHood)(head);
  }, (head, t) => {
    // They look up a little, at whoever looks down at the town.
    head.rotation.x = -0.26 + Math.sin(t * 0.5 + (sheila ? 2 : 0)) * 0.05;
    head.rotation.y = Math.sin(t * 0.21 + (sheila ? 3 : 0)) * 0.24;
    head.rotation.z = Math.sin(t * 0.37 + (sheila ? 4 : 0)) * 0.05;
  });
}

// ── The orc in the machine ───────────────────────────────────────────────────────────────────────

/** The orc that Phosphor shows when nothing is open, in dots. Its eyes and tusks shine brighter than the rest. */
export const PORTRAIT = [
  '       #######       ',
  '#    ###########    #',
  '##  #############  ##',
  '### ############# ###',
  '#####   #####   #####',
  ' ####   #####   #### ',
  '  ###   #####   ###  ',
  '   ###############   ',
  '   ######   ######   ',
  '   ### ####### ###   ',
  '   ### ####### ###   ',
  '   #             #   ',
  '    ## ####### ##    ',
  '     ###########     ',
  '       #######       ',
];
export const SPARKLE = PORTRAIT.map((_, i) => ([5, 6, 9, 10, 11].includes(i) ? '      #       #      ' : ''.padEnd(21)));
/** What covers its eyes when it blinks: three rows, with as much in between as in the portrait. */
export const LIDS = ['###     ###', '###     ###', '###     ###'];
