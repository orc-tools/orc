// How Basics shows what a run is doing. The desk lends the tools, and a run
// that wants something speaks in signs: a question, a tick or a cross.
import { wreck } from './halls.js';
import { ask, card, cross, FRONT, pencil, print, tick, TURN } from './paper.js';

/** A ruler that lies along z, from one end to the other. */
export function ruler(kit, wide, [from, to], y = 0) {
  kit.box('wall', [wide, 0.07, to - from], [0, y, (from + to) / 2]);
  const ticks = [];
  for (let i = 1; i * 0.2 < to - from - 0.05; i++) {
    const z = from + i * 0.2;
    ticks.push([[wide * (i % 5 ? 0.27 : 0.04), z], [wide * 0.5, z]]);
  }
  print(kit, ticks, { color: 'lead', wide: 0.045, y: y + 0.08 });
  print(kit, [[[-wide * 0.36, from], [-wide * 0.36, to]]], { color: 'roof', wide: wide * 0.16, y: y + 0.08 });
  for (const z of [from + 0.06, to - 0.06]) kit.box('brass', [wide + 0.02, 0.09, 0.12], [0, y, z]);
}

/** A sheet to draw on, dark enough for the yellow of a plan. */
export function site(kit) {
  const half = 2.75;
  kit.box('plan', [half * 2, 0.05, half * 2], [0, 0, 0]);
  const grid = [];
  for (let i = -3; i <= 3; i++) {
    grid.push([[i * 0.76, -half + 0.2], [i * 0.76, half - 0.2]], [[-half + 0.2, i * 0.76], [half - 0.2, i * 0.76]]);
  }
  print(kit, grid, { color: 'chalk', wide: 0.045, y: 0.062 });
  const frame = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(corner => corner.map(n => n * (half - 0.2)));
  print(kit, [[...frame, frame[0]]], { color: 'planning', wide: 0.08, y: 0.07, glow: 0.8 });
  // A set square and a ruler, where the crew looks at the plan.
  kit.group({ at: [2.1, 0.05, 2.1], turn: 0.5 }, () => {
    const [a, b, c] = [[-0.62, 0.5], [0.78, 0.5], [-0.62, -0.8]];
    for (const [from, to] of [[a, b], [b, c], [c, a]]) kit.bar('planning', [from[0], 0.05, from[1]], [to[0], 0.05, to[1]], 0.17, { glow: 0.5 });
  });
  kit.group({ at: [-2.6, 0, 2.95], turn: TURN + 0.06 }, () => ruler(kit, 0.5, [0, 3.4]));
}

/** A crane made of a pencil in a reel of thread, a ruler and a paper clip. */
export function works(kit, { level }) {
  // The crane has a different seed from the hall. Clear the tallest fold at each level.
  const top = 4.9 + level * 0.72;
  kit.group({ at: [2.94, 0, -1.9] }, () => {
    kit.post('wood', [0.66, 0.13], [0, 0, 0], { sides: 16 });
    kit.post('roof', [0.5, 0.5], [0, 0.13, 0], { sides: 16 });
    kit.post('wood', [0.66, 0.13], [0, 0.63, 0], { sides: 16 });
    kit.group({ at: [0, top, 0], tilt: Math.PI, scale: 1.2 }, () => pencil(kit, 'working', (top - 0.4) / 1.2 - 1, { glow: 0.4 }));
    kit.moving({ at: [0, top, 0] }, arm => {
      ruler(arm, 0.62, [-1.5, 3.9]);
      arm.box('roof', [0.7, 0.5, 0.62], [0, -0.16, -1.2]);
      arm.box('wall', [0.72, 0.52, 0.26], [0, -0.17, -1.42]);
      arm.moving({ at: [0, 0, 3.6] }, thread => thread.bar('frame', [0, 0, 0], [0, -1, 0], 0.03), (thread, t) => {
        thread.scale.y = 1.5 + Math.sin(t * 0.32) * 0.7;
      });
      arm.moving({ at: [0, 0, 3.6] }, load => {
        const wire = [[0, 0.02], [-0.16, -0.1], [-0.16, -0.56], [0.16, -0.56], [0.16, -0.04], [0, 0.02]];
        for (let i = 1; i < wire.length; i++) load.bar('metal', [...wire[i - 1], 0], [...wire[i], 0], 0.06);
        for (const side of [-1, 1]) card(load, 'roof', [[side * 0.62, -1.06, 0.56], [side * 0.62, -1.06, -0.56], [0, -0.46, -0.56], [0, -0.46, 0.56]], {}, 0.07);
      }, (load, t) => {
        load.position.y = -1.5 - Math.sin(t * 0.32) * 0.7;
        load.rotation.y = Math.sin(t * 0.5) * 0.3;
      });
    }, (arm, t) => {
      arm.rotation.y = -0.75 + Math.sin(t * 0.21) * 0.8;
    });
  });
  // What the crew still has to cut, and the glue.
  for (let i = 0; i < 4; i++) kit.box(i === 3 ? 'roof' : 'wall', [1, 0.07, 0.8], [2.3, i * 0.07, 2.15], { turn: 0.3 - i * 0.12 });
  kit.group({ at: [1.36, 0, 3.1] }, () => {
    kit.spun('wall', [[0.32, 0], [0.34, 0.06], [0.34, 0.72], [0.16, 0.92]], [0, 0, 0], { sides: 12 });
    kit.post('working', [0.35, 0.34], [0, 0.2, 0], { sides: 12, glow: 0.4 });
    kit.cone('working', [0.17, 0.46], [0, 0.92, 0], { sides: 10, glow: 0.4 });
  });
}

/** A lamp that reads the page line by line. */
export function tower(kit) {
  kit.shade([2.4, 2.4], [0, 0.03, 0], 0.4);
  // From here +z is where the hall stands.
  kit.group({ turn: Math.atan2(-3.27, 1.67) }, () => {
    kit.post('lead', [0.86, 0.2, 0.78], [0, 0, 0], { sides: 20 });
    kit.post('reviewing', [0.5, 0.06], [0, 0.2, 0], { sides: 16, glow: 0.5 });
    const [foot, elbow, neck] = [[0, 0.24, 0], [0, 2.5, -1], [0, 4.35, 0.5]];
    for (const [from, to] of [[foot, elbow], [elbow, neck]]) for (const x of [-0.13, 0.13]) kit.bar('frame', [x, from[1], from[2]], [x, to[1], to[2]], 0.11);
    for (const [, y, z] of [foot, elbow, neck]) kit.post('metal', [0.17, 0.5], [-0.25, y, z], { sides: 10, lean: -TURN });
    kit.moving({ at: neck }, head => {
      head.group({ tilt: -0.86 }, () => {
        head.spun('reviewing', [[0.98, -1.25], [0.5, -0.5], [0.3, -0.34], [0.3, 0.12], [0.16, 0.2]], [0, 0, 0], { sides: 18, glow: 0.55 });
        head.post('light', [0.9, 0.02], [0, -1.25, 0], { sides: 18, glow: 1 });
      });
      head.ray('reviewing', [5.6, 3], [0, -0.5, 0.5], { tilt: 0.86, strength: 1.5, day: 0.75 });
      head.light('reviewing', 1.4, [0, -0.6, 0.7], { strength: 0.6, halo: 1.7, day: 0.2 });
    }, (head, t) => {
      // To the end of the line, and quickly back to the next one.
      const line = (t * 0.14) % 1;
      head.rotation.y = 0.42 - (line < 0.86 ? line / 0.86 : 1 - (line - 0.86) / 0.14) * 0.84;
    });
  });
}

/** A speech bubble that sprang up on folded paper, high enough that the name of the run behind it does not cover it. */
export function signal(kit) {
  kit.pulse('waiting', 3.4, [0.6, 0.12, 0.5]);
  kit.group({ at: [0.6, 0, 0.5], turn: FRONT }, () => {
    kit.box('wall', [1.3, 0.1, 1.3]);
    kit.moving({ at: [0, 0.1, 0] }, sign => {
      for (let i = 0; i < 16; i++) sign.box('wall', [0.54, 0.12, 0.54], [0, i * 0.25, 0], { turn: i % 2 ? FRONT : 0, shade: i % 2 ? 0.88 : 1 });
      sign.group({ at: [0, 4, 0] }, () => {
        sign.box('waiting', [3, 2.3, 0.5], [0, 0, 0], { round: 0.24, glow: 0.92 });
        sign.slab('waiting', [[-1, 0], [-0.3, 0], [-1.15, 0.66]], 0.4, [0, 0.06, -0.2], { tilt: TURN, glow: 0.92 });
        sign.group({ at: [0, 0.56, 0.26] }, () => ask(sign, 'lead', 1.62));
      });
    }, (sign, t) => {
      sign.scale.y = 1 + Math.sin(t * 1.3) * 0.03;
      sign.rotation.z = Math.sin(t * 0.65) * 0.035;
    });
  });
  kit.light('waiting', 9, [1, 1.4, 0.9], { strength: 1.2, day: 0.3 });
  kit.light('waiting', 1, [0.7, 5.1, 0.6], { strength: 0.34, halo: 2.4, day: 0.1 });
}

/** Paper pennants, and the tick that ends each send-off. */
export function bunting(kit) {
  const poles = [[-2.3, 2.5, 1.9], [0.5, 3.2, 1.5], [3.05, 2.5, 1.9], [3.1, 0, 1.9]];
  poles.forEach(([x, z, tall], i) => {
    kit.bar('frame', [x, 0, z], [x, tall, z], 0.09);
    kit.ball('ready', 0.14, [x, tall + 0.08, z], { detail: 0, glow: 0.8 });
    const next = poles[i + 1];
    if (!next) return;
    const along = share => [x + (next[0] - x) * share, tall + (next[2] - tall) * share - 0.1 - Math.sin(share * Math.PI) * 0.34, z + (next[1] - z) * share];
    const turn = Math.atan2(-(next[1] - z), next[0] - x);
    for (let k = 0; k < 6; k++) {
      kit.bar('frame', along(k / 6), along((k + 1) / 6), 0.03);
      if (k) kit.group({ at: along(k / 6), turn, sway: 0.1 }, () => kit.slab(k % 2 ? 'ready' : 'white', [[-0.17, 0], [0.17, 0], [0, 0.42]], 0.03, [0, 0, 0], { tilt: TURN, glow: 0.7 }));
    }
  });
  kit.group({ at: [0.5, 1.6, 3.2], turn: FRONT }, () => tick(kit, 'ready', 2.9, { glow: 0.9, deep: 0.8 }));
  kit.light('ready', 5, [0.6, 1.4, 3.2], { strength: 0.85, day: 0.12 });
  kit.light('ready', 1, [0.7, 2.7, 3.4], { strength: 0.6, halo: 2.6, day: 0.15 });
}

/** A flag, with a pencil for a pole. */
export function flag(kit) {
  kit.group({ at: [2.5, 0, 1.5] }, () => {
    kit.post('lead', [0.5, 0.16, 0.42], [0, 0, 0], { sides: 14 });
    kit.group({ at: [0, 0.1, 0], scale: 0.72 }, () => pencil(kit, 'done', 6, { glow: 0.3 }));
    kit.flag('done', [2.3, 1.4], [0, 3.3, 0], { turn: FRONT, glow: 0.55 });
    kit.light('done', 3.4, [0.4, 2, 0.4], { strength: 0.6, day: 0 });
  });
}

/** It did not work out. A cross says so when nobody meant it to end like this. */
export function ruin(kit, { level, state }) {
  kit.shade([5, 4.6], [0.1, 0.03, 0.1], 0.36);
  wreck(kit, level);
  if (state !== 'failed') return;
  kit.group({ at: [0.9, 0, 2.9], turn: FRONT }, () => {
    kit.box('lead', [1, 0.12, 0.7]);
    kit.bar('frame', [0, 0.1, 0], [0, 1.1, 0], 0.16);
    kit.group({ at: [0, 0.75, 0] }, () => cross(kit, 'failed', 1.9, { glow: 0.9 }));
  });
  kit.light('failed', 4.4, [0.9, 1.2, 2.9], { strength: 0.8, day: 0.1 });
}
