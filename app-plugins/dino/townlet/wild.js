// What grows, steams and grazes in the caldera.
import { egg, FRONT, hatchling, limb, LONG_NECK, longNeck, longNeckBody, skull, spot, TAU, TRIKE_NECK, trikeBody, trikeHead } from './cast.js';

/** Alternate long, drooping fronds with younger ones reaching up to the light. */
export function crown(kit, at, long, color, rise) {
  for (let i = 0; i < 8; i++) {
    const young = i % 2;
    const turn = (i / 8) * TAU + kit.random(-0.12, 0.12);
    const scale = long * kit.random(0.94, 1.14) * (young ? 0.78 : 1);
    kit.group({ at, turn, scale, tilt: -rise - young * 0.46 }, () => {
      kit.slab(color, [[0, -0.04], [-0.19, 0.49], [0.17, 0.49]], 0.035, [0, 0, 0], { shade: young ? 1.17 : 0.8 });
      kit.slab(color, [[-0.19, 0], [-0.14, 0.34], [0.07, 0.69], [0.21, 0.22], [0.17, 0]], 0.03, [0, 0, 0.47], { tilt: rise + 0.46, shade: young ? 1.36 : 1.04 });
    });
  }
}

const fern = (kit, size, color) => kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.03 }, () => crown(kit, [0, 0.05, 0], 0.95, color, 0.72));

/** A thick stem in scales, with a cone in its crown. */
export function cycad(kit, size) {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.02 }, () => {
    for (let i = 0; i < 4; i++) kit.post('trunk', [0.24, 0.22, 0.17], [0, i * 0.2, 0], { sides: 7, turn: i * 0.4, shade: 0.9 + (i % 2) * 0.18 });
    crown(kit, [0, 0.82, 0], 1.05, 'leaf.1', 0.62);
    kit.ball('flower.0', [0.16, 0.32, 0.16], [0, 1.12, 0], { detail: 0 });
  });
}

export function treeFern(kit, size) {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.02 }, () => {
    const lean = kit.random(-0.14, 0.14);
    limb(kit, 'trunk', [0, 0, 0], [lean * 0.6, 1, 0], [0.13, 0.09], { sides: 6 });
    limb(kit, 'trunk', [lean * 0.6, 0.96, 0], [lean * 2, 1.9, 0], [0.095, 0.075], { sides: 6 });
    crown(kit, [lean * 2, 1.86, 0], 1.2, 'leaf', 0.42);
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

/** An amethyst with a dark root and a pale, faceted point. */
export function crystal(kit, at, tall, wide, lean) {
  kit.group({ at, lean, scale: [wide, tall, wide] }, () => {
    kit.post('hide', [1, 0.28, 0.85], [0, 0, 0]);
    kit.post('gem', [0.85, 0.46, 0.82], [0, 0.28, 0], { glow: 0.26 });
    kit.cone('flower.2', [0.82, 0.26], [0, 0.74, 0], { glow: 0.42 });
  });
}

export const small = [
  kit => treeFern(kit, kit.random(0.62, 1.26)),
  kit => cycad(kit, kit.random(0.72, 0.95)),
  kit => fern(kit, kit.random(0.75, 1.05), kit.pick(['leaf.0', 'leaf.2', 'leaf.3'])),
  kit => monkeyPuzzle(kit, kit.random(0.54, 1.12)),
  horsetails,
  kit => {
    boulder(kit);
    kit.group({ at: [-0.42, 0, 0.42] }, () => fern(kit, 0.6, 'leaf.2'));
  },
  kit => obsidian(kit, kit.random(0.7, 1.2)),
  kit => {
    crystal(kit, [0, 0, 0], kit.random(1.1, 2.1), 0.35, -0.16);
    crystal(kit, [-0.28, 0, 0], 0.92, 0.26, 0.42);
    kit.post('rock', [0.34, 0.38, 0.22], [0.24, 0, 0.26]);
  },
];

/** The print of a rex, three long toes and a heel. `more` makes them wider. */
const print = more => [
  ...[-0.62, 0, 0.62].map((turn, i) => ({ turn, outline: [[-0.13, 0.42], [-0.19, 1], [0, i === 1 ? 1.9 : 1.6], [0.19, 1], [0.13, 0.42]].map(([x, z]) => [x + Math.sign(x) * more, z + (z > 1.5 ? 2 : z < 0.5 ? -1 : 0) * more]) })),
  { turn: 0, outline: Array.from({ length: 9 }, (_, i) => [Math.cos((i / 9) * TAU) * (0.46 + more), Math.sin((i / 9) * TAU) * (0.42 + more) - 0.2]) },
];

/** The yard faces the viewer. Leave the two flanks free for the signal and tower. */
export function yard(kit, surface, side) {
  const bank = [[-3, -1.8], [-1.8, -3.54], [1.28, -3.69], [3.36, -2.24], [3.14, 0.25], [3.77, 1.9], [2.16, 3.72], [-0.7, 3.05], [-2.71, 1.32]];
  kit.slab(surface, bank.map(([x, z]) => [side * x * kit.random(0.82, 1.07), z * kit.random(0.86, 1.07)]), 0.035);
  if (surface === 'meadow') {
    kit.post('leaf.0', [1.98, 0.041], [side * 1.92, 0, 1.45], { sides: 9, shade: 0.85 });
    kit.group({ at: [side * 2.35, 0, 1.68] }, () => fern(kit, 1.08, 'leaf.2'));
    kit.group({ at: [side * 2.92, 0, -2.3] }, () => treeFern(kit, kit.random(0.87, 1.4)));
    for (let i = 0; i < 5; i++) {
      const x = -side * (0.52 + 0.12 * i * i);
      kit.post('stone', [kit.random(0.3, 0.45), 0.082 + i * 0.008], [x, 0, 0.72 + i * 0.46], { turn: i, shade: kit.random(1.02, 1.28) });
    }
  } else if (surface === 'sand') {
    // A meandering trail of three-toed prints across the flats.
    for (const [x, z, turn] of [[0.58, 2.82, 2], [1.77, 2.54, 2.48], [2.27, 1.4, 2.74]]) {
      kit.group({ at: [side * x, 0, z], turn: side * turn, scale: [0.46, 1, 0.46] }, () => {
        for (const toe of print(0.055)) kit.group({ turn: toe.turn }, () => kit.slab('ground', toe.outline, 0.043, [0, 0, 0], { shade: 0.72 }));
      });
    }
  } else if (surface === 'cinder') {
    for (let i = 0; i < 6; i++) {
      const x = i * 0.72 - 0.8;
      kit.post('soil', [0.51, 0.055 + i * 0.01], [side * x, 0, 0.74 + i * 0.38 + Math.sin(i) * 0.36], { shade: kit.random(1.16, 1.58) });
    }
    kit.group({ at: [side * 2.96, 0, -2.1] }, () => obsidian(kit, 1.58));
  } else {
    // A rib sticks out a little further than the one before it.
    for (let i = 0; i < 5; i++) {
      const x = side * (1.12 + 0.54 * i);
      const z = 2.68 - i * 0.22;
      limb(kit, 'ivory', [x, 0, z], [x - side * 0.11, 0.45 + i * 0.18, z - 0.42], [0.19, 0.035], { sides: 5 });
    }
  }
}

/** Mineral terraces around the deep blue vent of a hot spring. */
export function pool(kit) {
  const bank = [[-1.94, -0.36], [-1.52, -1.12], [-0.85, -1.24], [-0.2, -1.7], [0.68, -1.63], [1.42, -1.06], [1.84, -0.4], [1.71, 0.42], [0.92, 0.8], [0.6, 1.56], [-0.52, 1.82], [-1.33, 1.2], [-1.4, 0.56]];
  [['sand', 1], ['spring.0', 0.93], ['spring.1', 0.82], ['spring.2', 0.75], ['spring.3', 0.66], ['spring.4', 0.42]].forEach(([color, scale], i) => {
    const outline = bank.map(([x, z]) => [x * scale, z * scale]);
    kit.slab(color, outline, 0.05 + i * 0.012, [i * 0.055, 0, -i * 0.06], { turn: i * 0.06, glow: i >= 3 ? 0.17 : 0 });
  });
  for (const [x, z, wide] of [[-0.46, 0.46, 0.48], [-0.18, 0.59, 0.2], [0.72, -0.78, 0.32]]) kit.box('ivory', [wide, 0.018, 0.06], [x, 0.111, z], { turn: FRONT, glow: 0.28 });
}

export const large = [
  // A staircase of basalt, with a tree fern on the highest step.
  kit => {
    const height = kit.random(1.65, 3.15);
    for (const [x, z, rise] of [[-1.48, -0.24, 0.48], [-0.45, -0.8, 1], [0.66, -0.62, 0.72], [1.46, 0.2, 0.44], [0.28, 0.56, 0.32], [-0.88, 0.57, 0.61], [-0.33, 1.42, 0.16]]) {
      const y = rise * height;
      kit.post('rock', [0.82, y, 0.69], [x, 0, z], { shade: 0.82 + rise * 0.34 });
      kit.post('meadow', [0.73, 0.16, 0.64], [x, y - 0.04, z], { shade: 0.96 + rise * 0.23 });
    }
    kit.group({ at: [-0.45, height + 0.1, -0.8] }, () => treeFern(kit, 0.86));
    kit.group({ at: [-0.33, height * 0.16 + 0.1, 1.42] }, () => fern(kit, 0.72, 'leaf.1'));
  },
  // The first of a clutch of giant eggs to hatch.
  kit => {
    kit.post('crop', [2.08, 0.13, 1.86], [0, 0, 0], { sides: 10 });
    kit.group({ at: [-0.82, 0.11, -0.55], lean: 0.17 }, () => egg(kit, 1.61, 'calm.1'));
    kit.group({ at: [1.03, 0.11, -0.16], lean: -0.12 }, () => egg(kit, 1.27, 'calm.1'));
    kit.group({ at: [-0.12, 0.12, 0.86], scale: 2.1 }, () => hatchling(kit, 'calm.1'));
  },
  kit => {
    pool(kit);
    kit.smoke('smoke', [0.26, 0.1, -0.3], { size: 0.3, height: 1.7, count: 4, speed: 0.09 });
    kit.group({ at: [-1.6, 0, 0.9] }, () => fern(kit, 0.8, 'leaf.2'));
    kit.group({ at: [1.5, 0, -1.3] }, () => cycad(kit, 0.9));
    for (const [x, z, size] of [[1.52, 0.49, 0.34], [1.06, 0.72, 0.21], [-0.7, 1.63, 0.2], [-1.52, -0.88, 0.44], [-1, -1.18, 0.29]]) kit.ball('stone', [size, size * 0.7, size], [x, size * 0.3, z], { detail: 0 });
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
