// What the runs live in: a stereo that gets another component at every level, a
// tower of glass and neon, and a stack of synthesizers that plays by itself.
// They stay within 1.9 of their middle, because the crew walks around them, and
// below 7 with whatever stands on the roof.
import { solid } from '/js/townlet-draft.js';
import { keys, knob, meter, speaker, spool } from './gear.js';
import { both, FRONT, sides, TAU, tube, TURN } from './neon.js';

/** A door with light behind it. It stands on `at` and faces +z. */
function door(kit, [x, y, z], [w, h], on) {
  kit.box('dark', [w + 0.14, h + 0.08, 0.06], [x, y, z]);
  kit.box('glass', [w, h, 0.05], [x, y, z + 0.03], { lit: on && 'light' });
  kit.box('dark', [0.05, h, 0.03], [x, y, z + 0.06]);
}

// ── The stereo ───────────────────────────────────────────────────────────────────────────────────

/** Every component from the ground up: how wide and how tall it is, and what is on its front. */
const COMPONENTS = [
  [3.4, 1.62, (kit, busy) => {
    both(side => speaker(kit, 0.6, [side * 0.98, 0.84, 0], busy));
    door(kit, [0, 0, 0], [0.42, 0.8], busy);
    kit.box('roof', [0.8, 0.09, 0.34], [0, 0.96, 0.15]);
  }],
  [3.1, 1.02, (kit, busy, side) => {
    if (side) {
      meter(kit, [2.5, 0.68], [0, 0.5, 0], busy);
      return;
    }
    // The deck, with the tape in it.
    kit.box('dark', [1.62, 0.8, 0.06], [-0.56, 0.1, 0]);
    kit.box('glass', [1.4, 0.58, 0.05], [-0.56, 0.21, 0.03], { lit: busy && 'light' });
    both(at => {
      kit.post('dark', [0.24, 0.05], [-0.56 + at * 0.36, 0.5, 0.06], { tilt: TURN, sides: 9 });
      kit.post('white', [0.1, 0.06], [-0.56 + at * 0.36, 0.5, 0.08], { tilt: TURN, sides: 6 });
    });
    for (let i = 0; i < 4; i++) kit.box(i ? 'metal' : 'pink', [0.2, 0.16, 0.1], [0.5 + i * 0.27, 0.2, 0], { lit: !i && busy && 'pink' });
    kit.box('glass', [1, 0.26, 0.05], [0.9, 0.56, 0], { lit: busy && 'yellow' });
  }],
  [3.1, 0.86, (kit, busy, side) => {
    // The dial of the radio.
    kit.box('dark', [2.76, 0.6, 0.06], [0, 0.13, 0]);
    kit.box('orange', [1.7, 0.36, 0.05], [side ? 0.42 : -0.42, 0.25, 0.03], { lit: busy && 'orange', shade: 0.9 });
    kit.box('failed', [0.07, 0.42, 0.06], [side ? 0.1 : -0.1, 0.22, 0.05]);
    knob(kit, 0.22, [side ? -0.96 : 0.96, 0.43, 0.05], 'white');
  }],
  [2.7, 1.02, (kit, busy, side) => {
    if (!side) {
      meter(kit, [2.2, 0.68], [0, 0.5, 0], busy, 6);
      return;
    }
    both(at => speaker(kit, 0.36, [at * 0.66, 0.5, 0], busy, 'violet'));
  }],
];
const STEPS = COMPONENTS.reduce((all, [, tall]) => [...all, all[all.length - 1] + tall], [0.12]);

function stereo(kit, level, busy) {
  kit.box('dark', [3.6, 0.12, 3.6]);
  const count = Math.min(4, level);
  COMPONENTS.slice(0, count).forEach(([wide, tall, front], i) => {
    kit.group({ at: [0, STEPS[i], 0] }, () => {
      kit.box(i % 2 ? 'case' : 'wall', [wide, tall - 0.06, wide], [0, 0, 0], { round: 0.07 });
      kit.box('dark', [wide - 0.2, 0.08, wide - 0.2], [0, tall - 0.07, 0]);
      sides(kit, side => kit.group({ at: [0, 0, wide / 2] }, () => front(kit, busy, side)));
      tube(kit, 'pink', [[-wide / 2, tall - 0.06, wide / 2], [wide / 2, tall - 0.06, wide / 2], [wide / 2, tall - 0.06, -wide / 2]], 0.07, { lit: busy && 'pink' });
    });
  });
  const [wide, top] = [COMPONENTS[count - 1][0], STEPS[count]];
  // The reels of the tape that is on right now.
  for (const x of [-0.24, 0.24]) {
    const at = [x * wide, top, -x * wide];
    if (busy) kit.moving({ at }, reel => spool(reel, wide * 0.25), (reel, t) => { reel.rotation.y = -t * 0.9; });
    else kit.group({ at }, () => spool(kit, wide * 0.25));
  }
  if (level < 5) return;
  both(side => {
    const [foot, tip] = [[side * 0.4 - 0.7, top, -0.7 - side * 0.4], [side * 1.05 - 0.7, top + 1.9, -0.7 - side * 1.05]];
    kit.bar('metal', foot, tip, 0.07);
    kit.ball('pink', 0.12, tip, { detail: 0, glow: busy ? 1 : 0.2 });
  });
}

// ── The tower ────────────────────────────────────────────────────────────────────────────────────

/** Windows in rows, some of them dark. Their middle is at [0, y] and they face +z. */
function panes(kit, [columns, rows], [w, h], [gapX, gapY], [y, z], busy) {
  for (let i = 0; i < columns; i++) {
    for (let k = 0; k < rows; k++) {
      kit.window([w, h], [(i - (columns - 1) / 2) * gapX, y + k * gapY, z], { lit: busy && kit.chance(0.72) && kit.pick(['light', 'light', 'warm', 'pink']) });
    }
  }
}

/** Every part of the tower that a level adds: how wide it is and how tall. */
const SHAFT = [[2.6, 1.1], [2.6, 1.1], [2.05, 1.04], [1.5, 1.04]];

function tower(kit, level, busy) {
  const neon = { lit: busy && 'pink' };
  const [ground, half] = [1.24, 1.7];
  kit.box('dark', [half * 2 + 0.16, 0.12, half * 2 + 0.16]);
  kit.box('wall', [half * 2, ground - 0.12, half * 2], [0, 0.12, 0]);
  sides(kit, () => {
    kit.box('dark', [2.9, 0.66, 0.05], [0, 0.2, half]);
    for (let i = 0; i < 5; i++) if (i !== 2) kit.box('glass', [0.48, 0.54, 0.05], [(i - 2) * 0.57, 0.26, half + 0.03], { lit: busy && 'light' });
    door(kit, [0, 0.12, half + 0.02], [0.44, 0.66], busy);
    kit.box('roof', [3.2, 0.1, 0.44], [0, 0.94, half + 0.2]);
    tube(kit, 'pink', [[-1.6, 0.99, half + 0.44], [1.6, 0.99, half + 0.44]], 0.08, neon);
  });
  tube(kit, 'pink', [[-half, ground + 0.02, half], [half, ground + 0.02, half], [half, ground + 0.02, -half]], 0.08, neon);

  let y = ground;
  SHAFT.slice(0, level - 1).forEach(([wide, tall], i) => {
    kit.box('case', [wide, tall, wide], [0, y, 0]);
    kit.group({ at: [0, y, 0] }, () => sides(kit, () => {
      panes(kit, [Math.round(wide / 0.44), 2], [0.27, 0.33], [0.42, 0.49], [0.14, wide / 2], busy);
    }));
    // The light runs up along its corners.
    for (const [x, z] of [[1, 1], [-1, 1], [1, -1]]) tube(kit, x > 0 && z > 0 ? 'pink' : 'violet', [[x * wide / 2, y, z * wide / 2], [x * wide / 2, y + tall, z * wide / 2]], 0.09, { lit: busy && (x > 0 && z > 0 ? 'pink' : 'violet') });
    y += tall;
    kit.box('wall', [wide + 0.1, 0.1, wide + 0.1], [0, y - 0.05, 0]);
    if (SHAFT[i + 1]?.[0] !== wide || i === level - 2) tube(kit, 'pink', [[-wide / 2, y + 0.06, wide / 2], [wide / 2, y + 0.06, wide / 2], [wide / 2, y + 0.06, -wide / 2]], 0.08, neon);
  });
  // The sign on its roof.
  const size = [1.5, 1.35, 1.25, 1.05, 0.65][level - 1];
  kit.group({ at: [0, y + 0.1, 0], turn: FRONT }, () => {
    both(side => kit.bar('dark', [side * size * 0.6, 0, -0.1], [side * size * 0.6, 0.3, 0], 0.09));
    const triangle = (grow, z, color) => tube(kit, color, [[-size - grow, 0.24 - grow * 0.6, z], [size + grow, 0.24 - grow * 0.6, z], [0, size * 1.6 + 0.24 + grow, z], [-size - grow, 0.24 - grow * 0.6, z]], 0.11, { lit: busy && color });
    triangle(0, 0, 'pink');
    triangle(-0.34 * size, 0.04, 'violet');
  });
  if (level >= 5) {
    kit.bar('metal', [-0.4, y, -0.4], [-0.4, y + 1.3, -0.4], 0.07);
    kit.ball('failed', 0.11, [-0.4, y + 1.35, -0.4], { detail: 0, glow: 1, blink: 0.4 });
  }
}

// ── The synthesizers ─────────────────────────────────────────────────────────────────────────────

/** How wide every synthesizer is. They stand flush at the back, so the keys of each lie open. */
const SYNTHS = [3.7, 3.1, 2.5, 1.9, 1.3];

function synths(kit, level, busy) {
  const back = -SYNTHS[0] / 2;
  let y = 0;
  SYNTHS.slice(0, level).forEach((wide, i) => {
    const [body, panel] = [i ? 0.5 : 0.86, 0.38];
    kit.group({ at: [back + wide / 2, y, back + wide / 2] }, () => {
      const half = wide / 2;
      kit.box(i % 2 ? 'case' : 'wall', [wide, body, wide], [0, 0, 0], { round: 0.05 });
      kit.box('dark', [wide - 0.6, panel, wide - 0.6], [-0.3, body, -0.3]);
      sides(kit, side => {
        // Seen from either side, the panel starts at the same end.
        const shift = side ? 0.3 : -0.3;
        keys(kit, wide - 0.62, [shift, body, half - 0.03], busy);
        const inner = wide - 0.6;
        kit.box('glass', [inner * 0.34, 0.2, 0.04], [shift - inner * 0.28, body + 0.1, half - 0.6], { lit: busy && 'light' });
        for (let k = 0; k < Math.round(inner * 1.3); k++) knob(kit, 0.075, [shift + inner * 0.02 + k * 0.3, body + 0.2, half - 0.6], k % 2 ? 'roof' : 'white');
        const count = Math.max(2, Math.round(wide / 0.62));
        if (i) for (let k = 0; k < count; k++) kit.window([0.34, 0.24], [(k - (count - 1) / 2) * (wide / count), 0.13, half], { lit: busy && kit.chance(0.8) && 'light' });
        else {
          door(kit, [0, 0, half], [0.46, 0.66], busy);
          for (const x of [-1.42, -0.86, 0.86, 1.42]) kit.window([0.4, 0.36], [x, 0.28, half], { lit: busy && 'light' });
        }
      });
      // The two corners where no keys are.
      kit.box('roof', [0.56, 0.12, 0.56], [half - 0.3, body, half - 0.3]);
      kit.post('metal', [0.17, 0.1], [half - 0.3, body + 0.12, half - 0.3], { sides: 9 });
      tube(kit, 'violet', [[-half, 0.03, half + 0.03], [half + 0.03, 0.03, half + 0.03], [half + 0.03, 0.03, -half]], 0.07, { lit: busy && 'violet' });
    });
    y += body + panel;
  });
  const wide = SYNTHS[level - 1] - 0.6;
  kit.group({ at: [back + wide / 2, y, back + wide / 2] }, () => {
    kit.box('roof', [wide + 0.06, 0.08, wide + 0.06]);
    // An aerial, so that everyone can hear it.
    if (level >= 5) {
      kit.bar('metal', [0, 0.08, 0], [0, 1.1, 0], 0.08);
      kit.ball('pink', 0.24, [0, 1.2, 0], { detail: 1, glow: busy ? 1 : 0.2 });
    }
  });
}

export const halls = [stereo, tower, synths];

// ── The plans ────────────────────────────────────────────────────────────────────────────────────

/** The same three as a hologram: the boxes they will be made of, as [half their width, foot, top], and how far each one stands back. */
const PLANS = [
  [[1.7, 0.12, 1.74], [1.55, 1.74, 2.76], [1.55, 2.76, 3.62]],
  [[1.7, 0.12, 1.24], [1.3, 1.24, 2.34], [1.3, 2.34, 3.44]],
  [[1.85, 0.12, 0.86], [1.55, 0.86, 1.74, 0.3], [1.25, 1.74, 2.62, 0.6], [0.95, 2.62, 3, 0.9]],
];
const square = (half, y) => [[-half, y, half], [half, y, half], [half, y, -half], [-half, y, -half], [-half, y, half]];
const circle = (x, y, z, radius) => Array.from({ length: 13 }, (_, i) => [x + Math.cos((i / 12) * TAU) * radius, y, z + Math.sin((i / 12) * TAU) * radius]);

/** A hall that somebody is still thinking about. It turns slowly in the light of the projector. */
export function plan(kit, kind) {
  // Smoked glass and bold lines show better than a plan that can be seen through.
  solid(kit, () => kit.moving({ at: [0, 0.42, 0], scale: 0.94 }, drawing => {
    for (const [half, foot, top, off = 0] of PLANS[kind]) {
      drawing.group({ at: [-off, 0, -off] }, () => {
        drawing.box('jet', [half * 2, top - foot, half * 2], [0, foot, 0], { clear: 0.55 });
        for (const y of [foot, top]) tube(drawing, 'planning', square(half, y), 0.075, { glow: 1 });
        for (const [x, z] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) drawing.bar('planning', [x * half, foot, z * half], [x * half, top, z * half], 0.075, { glow: 1 });
      });
    }
    if (kind === 0) for (const [x, y, z, radius] of [[-0.74, 3.64, 0.74, 0.72], [0.74, 3.64, -0.74, 0.72]]) tube(drawing, 'planning', circle(x, y, z, radius), 0.07, { glow: 1 });
    if (kind === 1) tube(drawing, 'planning', [[-1.2, 3.67, 0], [1.2, 3.67, 0], [0, 5.62, 0], [-1.2, 3.67, 0]], 0.1, { glow: 1 });
  }, (drawing, t) => {
    drawing.rotation.y = t * 0.12;
    drawing.position.y = Math.sin(t * 0.6) * 0.08;
  }));
}
