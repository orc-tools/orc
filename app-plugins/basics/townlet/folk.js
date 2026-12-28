// Who lives in Basics, how they live and what they drive.
import { card, crumple, DESK, pencil, TURN } from './paper.js';

/** A home folded from card, in the colour of whoever lives there. */
export function home(kit, { index, awake }) {
  const inside = awake ? 'light' : false;
  kit.shade([1.7, 1.7], [0, 0.03, 0], 0.3);
  [
    // A book that somebody put down open.
    () => {
      for (const side of [-1, 1]) {
        card(kit, 'crew', [[side * 0.6, 0.02, 0.6], [side * 0.6, 0.02, -0.6], [0, 1.02, -0.6], [0, 1.02, 0.6]], {}, 0.07);
        card(kit, 'wall', [[side * 0.5, 0.04, 0.55], [side * 0.5, 0.04, -0.55], [0, 0.88, -0.55], [0, 0.88, 0.55]], {}, 0.1);
      }
      kit.gable('lead', [0.03, 0.74, 0.78], [0, 0.02, 0.5], { turn: TURN, lit: inside });
    },
    // A cone, the way you make a party hat.
    () => {
      kit.cone('crew', [0.62, 1.24], [0, 0, 0], { sides: 12 });
      card(kit, 'lead', [[-0.21, 0.02, 0.62], [0.21, 0.02, 0.62], [0, 0.66, 0.31]], { lit: inside }, 0.03);
      kit.ball('wall', 0.09, [0, 1.24, 0], { detail: 0 });
    },
    // A carton of milk.
    () => {
      kit.box('wall', [0.84, 0.62, 0.84]);
      kit.box('crew', [0.86, 0.14, 0.86], [0, 0.46, 0]);
      kit.gable('crew', [0.84, 0.4, 0.84], [0, 0.6, 0]);
      kit.box('wall', [0.84, 0.16, 0.06], [0, 0.96, 0]);
      kit.box('lead', [0.28, 0.4, 0.05], [0, 0, 0.42], { lit: inside });
    },
  ][index % 3]();
  if (awake) kit.light('light', 1.8, [0.2, 0.5, 0.8], { strength: 0.8, halo: 0.4, day: 0 });
}

/** A paper figure on two feet. What it wears and carries says what it is here for. */
export function worker(kit, { role, index }) {
  const coat = { crew: 'crew', reviewer: 'reviewing', clearer: 'lead' }[role];
  for (const side of [-0.09, 0.09]) kit.box('lead', [0.11, 0.1, 0.17], [side, 0, 0.03]);
  kit.post(coat, [0.25, 0.5, 0.11], [0, 0.08, 0], { sides: 9 });
  kit.ball('white', 0.18, [0, 0.7, 0], { detail: 1, smooth: true });
  for (const side of [-1, 1]) {
    kit.ball('lead', 0.032, [side * 0.068, 0.72, 0.165], { detail: 0 });
    kit.bar(coat, [side * 0.14, 0.5, 0], [side * 0.24, 0.3, 0.12], 0.08, { shade: 0.9 });
  }
  if (role === 'reviewer') {
    kit.bar('lead', [0.24, 0.3, 0.13], [0.26, 0.56, 0.2], 0.05);
    kit.ring('lead', [0.15, 0.045], [0.27, 0.7, 0.23], { sides: 12, tilt: TURN });
  } else if (role === 'clearer') {
    kit.post('white', [0.235, 0.07, 0.215], [0, 0.17, 0], { sides: 9 });
    kit.bar('wood', [0.27, 0.12, 0.2], [0.24, 1, 0.02], 0.05);
    kit.box('roof', [0.34, 0.16, 0.12], [0.27, 0, 0.23]);
  }
  if (role === 'clearer' || (role === 'crew' && index === 0)) {
    // A hat from yesterday's paper.
    kit.gable('white', [0.3, 0.3, 0.5], [0, 0.8, 0], { turn: TURN });
    for (const side of [-1, 1]) kit.box('sheet', [0.54, 0.12, 0.04], [0, 0.78, side * 0.16], { tilt: side * 0.16 });
  } else if (role === 'crew' && index === 1) {
    kit.group({ at: [0.3, 0, 0.12], lean: -0.08, scale: 0.5 }, () => pencil(kit, 'roof', 1.2));
  } else if (role === 'crew') {
    kit.box('white', [0.4, 0.34, 0.03], [0, 0.26, 0.26], { tilt: -0.3 });
  }
}

/** A lorry with a waste-paper basket on its back. */
export function wagon(kit, { cargo }) {
  kit.group({ at: [0, DESK, 0] }, () => {
    for (const z of [-0.95, 0.95]) for (const x of [-0.58, 0.42]) kit.post('lead', [0.27, 0.16], [x, 0.27, z], { sides: 14, lean: -TURN });
    kit.box('lead', [0.94, 0.12, 3], [0, 0.3, 0]);
    kit.box('roof', [1.1, 0.62, 0.86], [0, 0.42, 1]);
    kit.wedge('roof', [1.1, 0.5, 0.3], [0, 1.04, 1.28]);
    kit.box('roof', [1.1, 0.5, 0.56], [0, 1.04, 0.85]);
    kit.box('wall', [1.18, 0.07, 0.72], [0, 1.54, 0.8]);
    kit.box('glass', [0.05, 0.32, 0.4], [0.54, 1.1, 0.86], { lit: true });
    kit.box('glass', [0.88, 0.42, 0.05], [0, 1.12, 1.38], { tilt: -0.54, lit: true });
    for (const x of [-0.36, 0.36]) kit.post('light', [0.1, 0.05], [x, 0.62, 1.42], { sides: 10, tilt: TURN, lit: true });
    kit.ball('waiting', 0.1, [0, 1.68, 0.8], { detail: 0, glow: 1, blink: 0.8 });
    kit.light('light', 2.6, [0, 0.5, 2.1], { strength: 0.7, day: 0 });
    kit.group({ at: [0, 0.42, -0.5] }, () => {
      if (cargo === 'keepsake') return kit.group({ scale: 1.2 }, () => kit.part('keepsake'));
      kit.post('metal', [0.46, 0.9, 0.62], [0, 0, 0], { sides: 14 });
      kit.post('lead', [0.56, 0.02], [0, 0.89, 0], { sides: 14 });
      kit.ring('metal', [0.62, 0.09], [0, 0.9, 0], { sides: 14, shade: 1.1 });
      if (cargo !== 'rubble') return;
      for (const [x, y, z, size] of [[-0.2, 0.98, 0.14, 0.34], [0.24, 1, -0.1, 0.32], [0, 1.24, 0.08, 0.3], [0.1, 0.96, 0.34, 0.22]]) crumple(kit, 'wall', [x, y, z], size);
    });
  });
}

/** A paper plane. */
export function roamer(kit, { index }) {
  const color = ['white', 'roof', 'leaf.1'][index % 3];
  kit.moving({ at: [0, 0.4, 0], scale: 1.15 }, plane => {
    const [nose, tail] = [[0, 0, 1.3], [0, 0, -0.95]];
    for (const side of [-1, 1]) {
      card(plane, color, [nose, tail, [side * 0.95, 0.2, -0.95]], {}, 0.035);
      card(plane, color, [nose, tail, [side * 0.03, -0.42, -0.95]], { shade: 0.9 }, 0.035);
    }
  }, (plane, t) => {
    plane.rotation.z = Math.sin(t * 0.8) * 0.2;
    plane.rotation.x = Math.sin(t * 0.55) * 0.07;
  });
}
