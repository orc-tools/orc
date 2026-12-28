// What grows, steams and grazes where nobody builds.
import { egg, FRONT, limb, LONG_NECK, longNeck, longNeckBody, skull, spot, TAU, TRIKE_NECK, trikeBody, trikeHead } from './cast.js';

/** Leaves around the top of a stem. They rise by `rise` and then bend down. */
function crown(kit, at, count, long, color, rise) {
  for (let i = 0; i < count; i++) {
    kit.group({ at, turn: (i / count) * TAU + (i % 2) * 0.16, tilt: -rise - (i % 3) * 0.09 }, () => {
      const look = { shade: 0.9 + (i % 3) * 0.1 };
      kit.slab(color, [[-0.05, 0], [-0.15, 0.56], [0.15, 0.56], [0.05, 0]].map(([x, z]) => [x * long, z * long]), 0.035, [0, 0, 0], look);
      kit.group({ at: [0, 0, 0.54 * long], tilt: rise + 0.42 }, () => kit.slab(color, [[-0.15, 0], [0, 0.52], [0.15, 0]].map(([x, z]) => [x * long, z * long]), 0.03, [0, 0, 0], look));
    });
  }
}

const fern = (kit, size, color) => kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.03 }, () => crown(kit, [0, 0.05, 0], 9, 0.95, color, 0.72));

/** A thick stem in scales, with a cone in its crown. */
export function cycad(kit, size) {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.02 }, () => {
    for (let i = 0; i < 4; i++) kit.post('trunk', [0.24, 0.22, 0.17], [0, i * 0.2, 0], { sides: 7, turn: i * 0.4, shade: 0.9 + (i % 2) * 0.18 });
    crown(kit, [0, 0.82, 0], 10, 1.05, 'leaf.1', 0.62);
    kit.ball('flower.0', [0.14, 0.26, 0.14], [0, 1, 0], { detail: 0 });
  });
}

export function treeFern(kit, size) {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.02 }, () => {
    const lean = kit.random(-0.14, 0.14);
    limb(kit, 'trunk', [0, 0, 0], [lean * 0.6, 1, 0], [0.13, 0.09], { sides: 6 });
    limb(kit, 'trunk', [lean * 0.6, 0.96, 0], [lean * 2, 1.9, 0], [0.095, 0.075], { sides: 6 });
    crown(kit, [lean * 2, 1.86, 0], 10, 1.2, 'leaf', 0.42);
  });
}

/** A tall tree with a flat crown, the kind that long-necks like. */
function monkeyPuzzle(kit, size) {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.014 }, () => {
    limb(kit, 'trunk', [0, 0, 0], [0.05, 2.5, 0], [0.17, 0.07], { sides: 7 });
    [[0.66, 1.5, 0.92], [1.02, 1.95, 1], [0.82, 2.34, 1.1], [0.48, 2.66, 1.2]].forEach(([wide, y, shade], i) => {
      kit.group({ at: [0.05, y, 0], turn: i, scale: [wide, 0.24, wide] }, () => kit.spun('leaf.0', [[0.62, 0], [1, 0.8], [0.7, 1.6], [0, 1.95]], [0, 0, 0], { sides: 8, shade }));
    });
    for (const angle of [0.5, 2.4, 4.4]) kit.bar('trunk', [0.03, 1.2, 0], spot(angle, 0.52, 1.66), 0.07);
  });
}

function horsetails(kit) {
  kit.group({ at: [0, 0.001, 0], sway: 0.04 }, () => {
    for (let i = 0; i < 5; i++) {
      const [x, , z] = spot(i * 2.4, 0.12 + (i % 4) * 0.14);
      const joints = 3 + (i % 3);
      for (let k = 0; k < joints; k++) kit.post(k % 2 ? 'leaf.2' : 'leaf.0', [0.065, 0.29, 0.095], [x, k * 0.29, z], { sides: 4, shade: 1.1 });
      kit.cone('flower.1', [0.08, 0.2], [x, joints * 0.29, z], { sides: 5 });
    }
  });
}

/** Black glass that has not cooled down yet. */
function obsidian(kit, size) {
  for (const [x, z, tall, wide, lean, tilt] of [[0, 0, 1.15, 0.26, 0.06, 0], [0.32, 0.12, 0.72, 0.2, -0.36, 0.12], [-0.27, 0.16, 0.66, 0.2, 0.4, 0.1], [0.06, 0.34, 0.46, 0.17, 0, 0.46]]) {
    kit.cone('soot', [wide * size, tall * size], [x * size, 0, z * size], { sides: 5, lean, tilt, shade: 1.5 });
  }
  kit.post('lava', [0.36 * size, 0.04], [0.02, 0, 0.12 * size], { sides: 7, glow: 0.7 });
}

function boulder(kit) {
  kit.ball('rock', [0.52, 0.38, 0.44], [0, 0.14, 0], { detail: 0, turn: kit.random(0, 3) });
  kit.ball('meadow', [0.36, 0.12, 0.3], [-0.04, 0.45, -0.02], { detail: 0 });
  kit.ball('rock', [0.27, 0.22, 0.25], [0.48, 0.07, 0.24], { detail: 0, turn: 1, shade: 1.14 });
}

export const small = [
  kit => treeFern(kit, kit.random(0.72, 0.98)),
  kit => cycad(kit, kit.random(0.72, 0.95)),
  kit => fern(kit, kit.random(0.75, 1.05), kit.pick(['leaf.0', 'leaf.2', 'leaf.3'])),
  kit => monkeyPuzzle(kit, kit.random(0.66, 0.92)),
  horsetails,
  kit => {
    boulder(kit);
    kit.group({ at: [-0.42, 0, 0.42] }, () => fern(kit, 0.6, 'leaf.2'));
  },
  kit => obsidian(kit, kit.random(0.7, 0.95)),
];

/** The print of a rex, three long toes and a heel. `more` makes them wider. */
const print = more => [
  ...[-0.62, 0, 0.62].map((turn, i) => ({ turn, outline: [[-0.13, 0.42], [-0.19, 1], [0, i === 1 ? 1.9 : 1.6], [0.19, 1], [0.13, 0.42]].map(([x, z]) => [x + Math.sign(x) * more, z + (z > 1.5 ? 2 : z < 0.5 ? -1 : 0) * more]) })),
  { turn: 0, outline: Array.from({ length: 9 }, (_, i) => [Math.cos((i / 9) * TAU) * (0.46 + more), Math.sin((i / 9) * TAU) * (0.42 + more) - 0.2]) },
];

export const large = [
  // A hot spring, in every colour that likes the heat.
  kit => {
    [['sand', 1.95], ['spring.0', 1.68], ['spring.1', 1.46], ['spring.2', 1.24], ['spring.3', 1.04], ['spring.4', 0.68]].forEach(([color, wide], i) => {
      kit.post(color, [wide, 0.05 + i * 0.012], [Math.sin(i) * 0.05, 0, Math.cos(i * 2) * 0.05], { sides: 13, turn: i * 0.3 });
    });
    kit.smoke('smoke', [0, 0.1, 0], { size: 0.42, height: 2, count: 4, speed: 0.09 });
    kit.group({ at: [-1.6, 0, 0.9] }, () => fern(kit, 0.8, 'leaf.2'));
    kit.group({ at: [1.5, 0, -1.3] }, () => cycad(kit, 0.9));
    for (const [x, z, size] of [[1.7, 0.7, 0.26], [-0.7, 1.75, 0.2], [-1.6, -0.9, 0.3]]) kit.ball('stone', [size, size * 0.7, size], [x, size * 0.3, z], { detail: 0 });
  },
  // Someone heavy was here when the ground was still soft.
  kit => {
    kit.group({ at: [0, 0, 0.1], turn: Math.PI + 0.35, scale: 1.1 }, () => {
      for (const { turn, outline } of print(0.12)) kit.group({ turn }, () => kit.slab('sand', outline, 0.05));
      for (const { turn, outline } of print(0)) kit.group({ turn }, () => kit.slab('soil', outline, 0.065));
    });
    kit.group({ at: [1.6, 0, 0.9] }, horsetails);
    kit.group({ at: [-1.6, 0, 1] }, () => fern(kit, 0.85, 'leaf.0'));
  },
  // A mother three-horn at her nest.
  kit => {
    kit.spun('crop', [[0.5, 0], [0.86, 0.16], [0.94, 0.32], [0.8, 0.34], [0, 0.2]], [0.75, 0, 0.75], { sides: 12 });
    for (const [x, z, tint] of [[0.5, 0.62, 'cool'], [1.02, 0.6, 'cool'], [0.78, 1.04, 'cool']]) kit.group({ at: [x, 0.2, z] }, () => egg(kit, 0.42, tint));
    kit.group({ at: [-0.6, 0, -0.5], turn: 0.72, scale: 1.16 }, () => {
      trikeBody(kit);
      kit.moving({ at: TRIKE_NECK }, head => trikeHead(head), (head, t) => {
        head.rotation.set(0.12 + Math.sin(t * 0.4) * 0.16, Math.sin(t * 0.23) * 0.36, 0);
      });
    });
    kit.group({ at: [1.5, 0, -1] }, () => cycad(kit, 0.95));
    kit.group({ at: [-1.3, 0, 1.3] }, () => fern(kit, 0.8, 'leaf.2'));
  },
  // A long-neck who is always hungry.
  kit => {
    kit.group({ at: [-0.95, 0, 0.6] }, () => monkeyPuzzle(kit, 1.02));
    kit.group({ at: [0.75, 0, -0.5], turn: -FRONT, scale: 0.92 }, () => {
      longNeckBody(kit, 'calm.0');
      kit.moving({ at: LONG_NECK }, neck => longNeck(neck, 2.2, 'calm.0'), (neck, t) => {
        const bite = Math.max(0, Math.sin(t * 0.26));
        neck.rotation.set(-0.1 + bite * 0.3 + Math.sin(t * 1.7) * 0.02 * bite, Math.sin(t * 0.19) * 0.16, 0);
      });
    });
    kit.group({ at: [1.5, 0, 1.2] }, () => fern(kit, 0.7, 'leaf.3'));
  },
  // A volcano that went out long ago. Only one that needs somebody may glow.
  kit => {
    kit.spun('soil', [[1.9, 0], [1.4, 0.4], [0.94, 1.1], [0.72, 1.4], [0.58, 1.4], [0.5, 1.2], [0, 1.2]], [-0.1, 0, -0.1], { sides: 10, shade: 1.24 });
    kit.post('spring.4', [0.54, 0.05], [-0.1, 1.22, -0.1], { sides: 10 });
    for (const [angle, far, y, wide] of [[0.5, 1.34, 0.42, 0.42], [1.3, 1.08, 0.78, 0.36], [2.1, 1.5, 0.26, 0.4], [-0.3, 1.16, 0.68, 0.3]]) kit.ball('meadow', [wide, 0.16, wide * 0.8], spot(angle, far, y).map((v, i) => v - [0.1, 0, 0.1][i]), { detail: 0 });
    kit.group({ at: spot(0.95, 1.1, 0.52) }, () => fern(kit, 0.5, 'leaf.2'));
    kit.group({ at: [1.6, 0, -0.95] }, () => obsidian(kit, 0.75));
    kit.group({ at: [-1.45, 0, 1.2] }, () => fern(kit, 0.75, 'leaf.0'));
  },
  // One who lay down and stayed.
  kit => {
    kit.ball('sand', [2, 0.16, 1.5], [0, -0.03, 0]);
    kit.group({ turn: -FRONT + 0.3 }, () => {
      for (let i = 0; i < 8; i++) kit.box('ivory', [0.2, 0.18, 0.24], [Math.sin(i * 0.6) * 0.14, 0.42 - Math.abs(i - 2.5) * 0.09, 0.9 - i * 0.36], { shade: 0.94 });
      for (let i = 0; i < 4; i++) {
        for (const side of [-1, 1]) {
          const tall = [0.78, 0.96, 0.94, 0.7][i];
          const joints = [[0.1, 0.44], [0.6, 0.66], [0.82, 0.2], [0.76, -0.1]].map(([x, y]) => [side * x * tall, y * tall, 0.66 - i * 0.4]);
          joints.slice(1).forEach((end, k) => limb(kit, 'ivory', joints[k], end, [0.075 - k * 0.012, 0.063 - k * 0.012], { sides: 5 }));
        }
      }
      kit.group({ at: [0.05, 0.06, 1.35], turn: 0.3, lean: 0.16 }, () => skull(kit, 'soot', 0.1));
    });
    kit.group({ at: [1.4, 0, -1.2] }, () => treeFern(kit, 0.95));
    kit.group({ at: [-1.2, 0, 1.25] }, () => fern(kit, 0.7, 'leaf.2'));
  },
];
