// What stands on the pages of Basics that belongs to nobody: trees and hills
// cut from card, and things that were left on the desk.
import { boat, card, crane, crumple, dashes, DESK, FRONT, pencil, print, SHOULDER, spot, TAU, TURN, wing } from './paper.js';

// ── Trees ────────────────────────────────────────────────────────────────────────────────────────

/** Two flat shapes that slot into each other, the way trees stand in a model. */
function slotted(kit, outline, size) {
  kit.group({ turn: kit.random(-0.2, 0.2), scale: size, sway: 0.012 }, () => {
    kit.post('wood', [0.05, 0.6], [0, 0, 0], { sides: 4 });
    for (const turn of [0, TURN]) kit.slab('leaf', outline, 0.06, [turn ? -0.03 : 0, 0, turn ? 0 : 0.03], { tilt: -TURN, turn });
  });
}
const CROWNS = [
  [[-0.34, 0.5], [0.34, 0.5], [0.74, 0.92], [0.74, 1.5], [0.34, 1.94], [-0.34, 1.94], [-0.74, 1.5], [-0.74, 0.92]],
  [[-0.26, 0.4], [0.26, 0.4], [0.48, 1.1], [0.3, 2.05], [0, 2.6], [-0.3, 2.05], [-0.48, 1.1]],
  [[-0.72, 0.4], [0.72, 0.4], [0, 2.3]],
];

/** Cones of card, one on top of the other. */
function fir(kit, size) {
  kit.group({ scale: size, sway: 0.012 }, () => {
    kit.post('wood', [0.06, 0.4], [0, 0, 0], { sides: 5 });
    [[0.72, 0.86, 0.3], [0.56, 0.8, 0.82], [0.39, 0.78, 1.34]].forEach(([wide, tall, y], i) => {
      kit.cone('leaf', [wide, tall], [0, y, 0], { sides: 9, turn: i * 0.5, shade: 0.94 + i * 0.08 });
    });
  });
}

/** A bush of discs that slot into each other, round from every side. */
function bush(kit, size) {
  kit.group({ scale: size }, () => {
    const disc = [[-0.24, 0], [0.24, 0], [0.58, 0.3], [0.62, 0.62], [0.32, 0.98], [-0.32, 0.98], [-0.62, 0.62], [-0.58, 0.3]];
    for (let i = 0; i < 4; i++) kit.slab('leaf', disc, 0.05, [0, 0, 0], { tilt: -TURN, turn: i * (TURN / 2), shade: 0.94 + i * 0.04 });
  });
}

const small = [
  kit => slotted(kit, kit.pick(CROWNS), kit.random(0.85, 1.15)),
  kit => slotted(kit, kit.pick(CROWNS), kit.random(0.75, 1)),
  kit => fir(kit, kit.random(0.85, 1.2)),
  kit => bush(kit, kit.random(0.8, 1.05)),
  kit => {
    crumple(kit, 'sheet', [0, 0.3, 0], kit.random(0.3, 0.42));
    if (kit.chance(0.5)) crumple(kit, 'sheet', [0.52, 0.15, 0.2], 0.19);
  },
  // Something small that was left here.
  kit => kit.pick([pin, eraser, clip])(kit),
];

// ── Things from the desk ─────────────────────────────────────────────────────────────────────────

function pin(kit) {
  kit.group({ lean: -0.16, tilt: 0.1 }, () => {
    kit.cone('metal', [0.045, 0.6], [0, 0.56, 0], { sides: 5, tilt: Math.PI });
    kit.spun('roof', [[0.3, 0], [0.34, 0.07], [0.15, 0.14], [0.12, 0.42], [0.24, 0.52], [0.24, 0.62]], [0, 0.55, 0], { sides: 12 });
  });
}

function eraser(kit) {
  kit.group({ turn: kit.random(0, 3) }, () => {
    kit.box('wall', [0.42, 0.3, 1.1], [0, 0, 0], { round: 0.05 });
    kit.box('roof', [0.45, 0.33, 0.62], [0, 0, -0.2]);
  });
}

function clip(kit) {
  kit.group({ at: [0, 0.03, 0], turn: kit.random(0, 3) }, () => {
    const wire = [[-0.2, 0.55], [-0.2, -0.45], [-0.08, -0.6], [0.14, -0.6], [0.26, -0.45], [0.26, 0.62], [0.14, 0.76], [-0.02, 0.76], [-0.12, 0.62], [-0.12, -0.2]];
    for (let i = 1; i < wire.length; i++) kit.bar('metal', [wire[i - 1][0], 0, wire[i - 1][1]], [wire[i][0], 0, wire[i][1]], 0.055);
  });
}

/** A closed book that lies flat, with its back to +x. */
function book(kit, color, [wide, high, deep], at = [0, 0, 0], turn = 0) {
  kit.group({ at, turn }, () => {
    for (const y of [0, high - 0.07]) kit.box(color, [wide, 0.07, deep], [0, y, 0]);
    kit.box(color, [0.08, high, deep], [wide / 2 - 0.02, 0, 0]);
    kit.box('wall', [wide - 0.16, high - 0.14, deep - 0.14], [-0.03, 0.07, 0]);
    for (const y of [0.3, 0.5, 0.7]) kit.box('sheet', [wide - 0.14, 0.02, deep - 0.12], [-0.03, high * y, 0]);
    for (const [y, long] of [[0.56, 0.5], [0.32, 0.26]]) kit.box('wall', [0.03, 0.055, deep * long], [wide / 2 + 0.02, high * y, 0]);
  });
}

function pinwheel(kit, tall, color) {
  kit.bar('wood', [0, 0, 0], [0, tall, 0], 0.07);
  kit.moving({ at: [0.09, tall - 0.06, 0.09], turn: FRONT }, wheel => {
    for (let i = 0; i < 4; i++) {
      wheel.group({ lean: i * TURN }, () => {
        card(wheel, color, [[0, 0, 0.02], [0, 0.82, 0], [0.42, 0.42, 0.14]], {}, 0.03);
        card(wheel, 'wall', [[0, 0, 0.02], [0.42, 0.42, 0.14], [0.03, 0.12, 0.2]], {}, 0.03);
      });
    }
    wheel.ball('lead', 0.07, [0, 0, 0.2], { detail: 0 });
  }, (wheel, t) => {
    // The wind comes and goes.
    wheel.rotation.z = -t * 0.5 - Math.sin(t * 0.3) * 0.9;
  });
}

const large = [
  // A hill in layers, the way a map draws it.
  kit => {
    const rim = [1, 0.95, 1.04, 0.98, 0.94, 1.03, 0.97, 1.02];
    for (let i = 0; i < 6; i++) {
      const wide = 2.1 - i * 0.33;
      kit.slab(`hill.${i}`, rim.map((far, k) => {
        const [x, , z] = spot((k / 8) * TAU + 0.2, far * wide);
        return [x - i * 0.1, z * 0.86 - i * 0.12];
      }), 0.2, [0, i * 0.2, 0]);
    }
    for (const [x, y, z, size] of [[-0.62, 1.2, -0.7, 0.9], [1.05, 0.4, 0.55, 0.72], [0.15, 0.6, 1.05, 0.62]]) kit.group({ at: [x, y, z] }, () => fir(kit, size));
  },
  // A pond with a boat on it, and by night a candle in the boat.
  kit => {
    [['hill.0', 1.85], ['hill.2', 1.66], ['hill.3', 1.2], ['hill.4', 0.72]].forEach(([color, wide], i) => kit.post(color, [wide, 0.03], [i * -0.06, i * 0.022, i * -0.05], { sides: 20 }));
    kit.moving({ at: [0.1, 0.12, 0.1], turn: 1.1, scale: 0.86 }, ship => {
      boat(ship, 'wall');
      ship.box('light', [0.12, 0.2, 0.12], [0, 0.36, 0.52], { lit: true });
      ship.light('light', 2.6, [0, 0.5, 0.5], { strength: 0.7, halo: 0.8, day: 0 });
    }, (ship, t) => {
      ship.rotation.z = Math.sin(t * 0.7) * 0.06;
      ship.rotation.y = Math.sin(t * 0.13) * 0.8;
    });
    kit.group({ at: [-1.5, 0, 1.05] }, () => bush(kit, 0.8));
    kit.group({ at: [1.5, 0, -1.1] }, () => slotted(kit, CROWNS[0], 0.95));
  },
  kit => {
    [[-0.7, -0.5, 2.7, 'roof'], [0.75, -0.35, 2, 'leaf.1'], [0.1, 0.9, 1.5, 'roof']].forEach(([x, z, tall, color]) => {
      kit.group({ at: [x, 0, z] }, () => pinwheel(kit, tall, color));
    });
    kit.group({ at: [-1.3, 0, 0.8] }, () => bush(kit, 0.7));
  },
  // A mug that never had coffee in it.
  kit => {
    kit.group({ at: [-0.3, 0, -0.3] }, () => {
      kit.post('roof', [0.86, 1.7, 0.92], [0, 0, 0], { sides: 18 });
      kit.post('lead', [0.8, 0.03], [0, 1.69, 0], { sides: 18, shade: 1.6 });
      kit.group({ at: [0.66, 0.85, 0.66], turn: -FRONT, tilt: TURN }, () => kit.ring('roof', [0.44, 0.15], [0, 0, 0], { sides: 14 }));
      for (const [x, z, long, tilt, lean, color] of [[-0.3, -0.2, 2, -0.16, 0.12, 'leaf.1'], [0.3, -0.25, 1.7, -0.1, -0.2, 'wall'], [0, 0.32, 1.3, 0.22, -0.04, 'lead'], [-0.42, 0.3, 1.5, 0.1, 0.22, 'accent']]) {
        kit.group({ at: [x, 1.2 + long * 0.55, z], tilt, lean }, () => kit.group({ at: [0, 1, 0], tilt: Math.PI }, () => pencil(kit, color, long * 0.55)));
      }
    });
    kit.group({ at: [1.15, 0, 0.95] }, () => eraser(kit));
  },
  kit => {
    for (const [x, z, size] of [[-0.7, -0.6, 1.45], [0.6, -0.5, 1.15], [-0.1, 0.55, 1.05], [1.25, 0.45, 0.8], [-1.35, 0.5, 0.85]]) kit.group({ at: [x, 0, z] }, () => fir(kit, size));
  },
  // Scissors, and what is left of a sheet.
  kit => {
    kit.group({ at: [0.1, 0.05, 0], turn: 0.5 }, () => {
      for (const side of [-1, 1]) {
        kit.group({ at: [0, side > 0 ? 0.05 : 0, 0], turn: side * 0.2 }, () => {
          kit.slab('metal', [[-0.13, -0.3], [0.13, -0.3], [0.15, 0.4], [side * -0.06, 1.9]], 0.05, [0, 0, 0], { shade: side > 0 ? 1.08 : 0.96 });
          kit.bar('roof', [0, 0.05, -0.2], [side * -0.2, 0.05, -0.9], 0.18);
          kit.ring('roof', [0.36, 0.13], [side * -0.3, 0.08, -1.2], { sides: 14 });
        });
      }
      kit.post('lead', [0.08, 0.14], [0, 0, 0], { sides: 8 });
    });
    for (const [x, z, turn] of [[-1.1, 0.9, 0.3], [-0.75, 1.3, 1.3], [1.35, -0.9, 0.8]]) kit.slab('leaf', [[-0.22, -0.2], [0.26, -0.14], [0, 0.3]], 0.03, [x, 0, z], { turn });
    kit.group({ at: [1.3, 0, 0.9] }, () => crumple(kit, 'sheet', [0, 0.26, 0], 0.32));
  },
  // A stack of books somebody still wants to read.
  kit => {
    book(kit, 'leaf.0', [2.4, 0.46, 1.8], [0, 0, 0], 0.25);
    book(kit, 'lead', [2.1, 0.36, 1.6], [0.05, 0.46, -0.05], -0.12);
    book(kit, 'leaf.1', [1.8, 0.4, 1.35], [0, 0.82, 0], 0.5);
    kit.group({ at: [0, 1.22, 0], scale: 0.62 }, () => boat(kit, 'wall'));
  },
];

export const wild = (kit, { room }) => kit.pick(room > 1.6 ? large : small)(kit);

// ── Old Town ─────────────────────────────────────────────────────────────────────────────────────

/** It flies too high for the lamps, so it has a light of its own. */
const LANTERN = { glow: 0.3 };

/** The largest crane in town flies over a stack of books. */
export function landmark(kit) {
  kit.slab('cloth', page(-0.02), 0.03);
  kit.shade([5.6, 5], [0.1, 0.05, 0.1], 0.34);
  book(kit, 'roof', [3.6, 0.56, 2.9], [0, 0, 0], 0.16);
  book(kit, 'lead', [3.1, 0.42, 2.5], [-0.05, 0.56, 0], -0.1);
  book(kit, 'leaf.1', [2.7, 0.5, 2.1], [0, 0.98, 0], 0.3);
  kit.bar('metal', [0, 1.4, 0], [0, 3.3, 0], 0.06);
  kit.post('lead', [0.34, 0.1], [0, 1.48, 0], { sides: 14 });
  kit.moving({ at: [0, 3.1, 0], turn: 0.18, scale: 2.5 }, bird => {
    crane(bird, 'lantern', LANTERN);
    for (const side of [-1, 1]) {
      bird.moving({ at: [side * SHOULDER[0], SHOULDER[1], 0] }, feathers => wing(feathers, 'lantern', side, LANTERN), (feathers, t) => {
        feathers.rotation.z = side * (0.16 + Math.sin(t * 1.1) * 0.24);
      });
    }
  }, (bird, t) => {
    bird.position.y = Math.sin(t * 1.1 - 1.2) * 0.05;
    bird.rotation.y = Math.sin(t * 0.17) * 0.35;
  });
  kit.light('white', 6.5, [1.6, 2.4, 1.6], { strength: 0.85, day: 0 });
}

/** Whatever merged is folded into a crane. */
export function keepsake(kit, { index = 0 }) {
  const color = ['wall', 'leaf.1', 'roof'][index % 3];
  kit.post('sheet', [0.42, 0.05], [0, 0, 0], { sides: 4, turn: FRONT });
  kit.group({ at: [0, 0.05, -0.02], scale: 0.62 }, () => {
    crane(kit, color);
    for (const side of [-1, 1]) kit.group({ at: [side * SHOULDER[0], SHOULDER[1], 0], lean: side * 0.42 }, () => wing(kit, color, side));
  });
}

// ── Pages ────────────────────────────────────────────────────────────────────────────────────────

const HALF = 4.8;
/** How much of a page is folded over in the front. */
const EAR = 1.5;
/** A page without its front corner. */
const page = by => [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF - EAR], [HALF - EAR, HALF], [-HALF, HALF]].map(corner => corner.map(n => n + Math.sign(n) * by));

/** Lines to write on, or squares. */
function lines(kit) {
  const end = 4.4;
  if (kit.chance(0.5)) {
    for (let z = -3.4; z < 4.3; z += 0.72) print(kit, [-end, z], [z > 3.2 ? 2.6 : end, z]);
    print(kit, [-3.5, -end], [-3.5, end], { color: 'leaf.1' });
  } else {
    for (let along = -4; along < 4.3; along += 1) {
      const far = along > 3.2 ? 2.6 : end;
      print(kit, [-end, along], [far, along]);
      print(kit, [along, -end], [along, far]);
    }
  }
}

/** What a building is cut from: a box laid flat, with dashes where it folds, tabs to glue and a mark in every corner of the page. */
function pattern(kit) {
  const line = { color: 'cut', wide: 0.055 };
  kit.group({ at: [1.6, 0, 1.6], turn: FRONT, scale: 0.78 }, () => {
    const sides = [[-2, -0.5], [-1, -0.5], [-1, -1.5], [0, -1.5], [0, -0.5], [2, -0.5], [2, 0.5], [1, 0.5], [1, 1.5], [0, 1.5], [0, 0.5], [-2, 0.5]];
    sides.forEach((from, i) => print(kit, from, sides[(i + 1) % sides.length], line));
    for (const [from, to] of [[[-1, -0.5], [-1, 0.5]], [[0, -0.5], [0, 0.5]], [[1, -0.5], [1, 0.5]], [[-1, -0.5], [0, -0.5]], [[0, 0.5], [1, 0.5]]]) dashes(kit, from, to, 4, line);
    for (const tab of [[[2, -0.5], [2.24, -0.3], [2.24, 0.3], [2, 0.5]], [[-1, -1.5], [-0.8, -1.74], [-0.2, -1.74], [0, -1.5]], [[0, 1.5], [0.2, 1.74], [0.8, 1.74], [1, 1.5]]]) {
      for (let i = 1; i < tab.length; i++) print(kit, tab[i - 1], tab[i], line);
    }
  });
  for (const [x, z] of [[-1, 1], [1, -1], [-1, -1]]) {
    print(kit, [x * 4.4, z * 3.8], [x * 4.4, z * 4.4], line);
    print(kit, [x * 3.8, z * 4.4], [x * 4.4, z * 4.4], line);
  }
}

export function verge(kit) {
  kit.group({ at: [-3.95, 0, 1.16] }, () => slotted(kit, kit.pick(CROWNS), 1.22));
  kit.group({ at: [3.7, 0, -1.9] }, () => fir(kit, .88));
  kit.group({ at: [3.68, .04, 1.5], turn: -.4 }, clip);
}

/** A pad on the desk. Nobody has written on its first page yet, or somebody builds on it. */
export function ground(kit, { wild: empty }) {
  kit.tile('cover', 0.22, DESK, { grow: 0.1, turn: kit.random(-0.03, 0.03) });
  for (let i = 0; i < 3; i++) kit.tile('sheet', 0.15, DESK + 0.22 + i * 0.16, { grow: 0.02, turn: kit.random(-0.035, 0.035), shade: 0.97 });
  kit.slab('ground', page(0), 0.12, [0, -0.12, 0]);
  (empty ? lines : pattern)(kit);
  const [near, far] = [HALF - EAR, HALF];
  card(kit, 'roof', [[far, 0.02, near], [near, 0.02, far], [near + 0.1, 0.34, near + 0.1]], {}, 0.05);
}
