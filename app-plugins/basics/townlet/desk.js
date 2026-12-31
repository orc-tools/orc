// The notebooks of Basics, the pop-ups on their pages and what was left on the desk.
import { between, boat, card, crane, crumple, DESK, FRONT, pencil, print, SHOULDER, spot, TAU, TURN, wing } from './paper.js';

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
      kit.cone(['leaf.2', 'leaf.0', 'leaf.1'][i], [wide, tall], [0, y, 0], { sides: 7, turn: i * 0.5 });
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
    kit.box('shade', [wide - 0.14, 0.035, deep - 0.12], [-0.03, high * 0.45, 0]);
    for (const side of [-1, 1]) kit.box('brass', [0.14, high + 0.02, 0.085], [wide / 2 - 0.025, 0, side * deep * 0.37]);
    kit.box('brass', [0.03, 0.065, deep * 0.4], [wide / 2 + 0.02, high * 0.45, 0]);
    const [w, d] = [wide / 2 - 0.18, deep / 2 - 0.16];
    print(kit, [[[-w, -d], [w, -d], [w, d], [-w, d], [-w, -d]]], { color: 'brass', y: high + 0.012 });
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

// ── Pop-ups ──────────────────────────────────────────────────────────────────────────────────────

// Each scene returns the spot left for the hall. The crew lives around the
// front, so the relief stays inside the bend and opens towards the left.
export const landscapes = [
  // A harbour cut from two sheets of dyed card, with a folded boat at the jetty.
  kit => {
    kit.slab('hill.1', [[-3.12, -0.8], [0, -0.5], [1.9, 1.6], [0.9, 3.3], [-2.1, 3.6], [-3.12, 2.5]], 0.045);
    kit.slab('hill.3', [[-2.88, 0.1], [0.3, 0.7], [1.4, 1.9], [0.3, 3.08], [-2, 3.3], [-2.88, 2.3]], 0.025, [0, 0.045, 0]);
    kit.box('wood', [4.05, 0.23, 3.8], [0.25, 0, -0.28]);
    for (let i = 0; i < 6; i++) kit.box('wood', [0.7, 0.13, 0.22], [-0.55, 0.08, 1.72 + i * 0.25]);
    for (const x of [-0.92, -0.18]) kit.post('lead', [0.085, 0.44], [x, 0, 2.94], { sides: 6 });
    kit.group({ at: [-1.94, 0.08, 2.14], turn: -0.36, scale: 0.97 }, () => boat(kit, 'wall'));
    return { at: [0.25, 0.23, -0.28], scale: 0.96 };
  },
  // Steps down a hill of torn paper.
  kit => {
    for (let i = 0; i < 4; i++) {
      kit.post(`hill.${i + 1}`, [3.06 - i * 0.27, 0.19], [-0.08 * i, i * 0.19, -0.12 * i], { sides: 9, turn: i * 0.16 });
      kit.box('wall', [1.12, 0.19, 0.53], [0.5, 0.19 * i, 3.15 - 0.42 * i]);
    }
    kit.group({ at: [-2.19, 0.19, 1.54] }, () => fir(kit, 1.04));
    kit.group({ at: [-1.47, 0.19, 2.34] }, () => fir(kit, 0.69));
    return { at: [-0.24, 0.76, -0.36], turn: 0.27, scale: 0.9 };
  },
  // A garden of folded daisies. A second crease gives each petal a pale face.
  kit => {
    for (const [x, z, size] of [[-2.12, 1.26, 1.04], [-1.08, 2.28, 0.73], [0.26, 2.33, 0.5]]) {
      kit.group({ at: [x, 0, z], scale: size }, () => {
        kit.post('leaf.2', [1, 0.09], [0, 0, 0], { sides: 7 });
        kit.post('leaf.0', [0.07, 1], [0, 0, 0], { sides: 5 });
        for (let i = 0; i < 6; i++) kit.group({ at: [0, 1, 0], turn: i * TAU / 6 }, () => {
          const tip = [0, 0.48, 1];
          for (const side of [-1, 1]) card(kit, side < 0 ? 'wall' : 'shade', [[0, 0, 0], [side * 0.32, 0.11, 0.62], tip]);
        });
        kit.post('brass', [0.29, 0.22], [0, 1, 0], { sides: 8 });
      });
    }
    return { at: [0.46, 0, -0.26], turn: -0.18, scale: 0.97 };
  },
  // A toy railway. Both rails and all the sleepers are printed, only the engine stands up.
  kit => {
    const track = (i, radius) => {
      const [x, , z] = spot(i * TAU / 36, radius);
      return [x, z];
    };
    print(kit, Array.from({ length: 36 }, (_, i) => [track(i, 2.34), track(i, 2.98)]), { color: 'wood', wide: 0.18, y: 0.022 });
    print(kit, [2.45, 2.87].map(r => Array.from({ length: 37 }, (_, i) => track(i, r))), { color: 'frame', wide: 0.09, y: 0.028 });
    kit.group({ turn: -0.1 }, () => {
      kit.box('lead', [1.93, 0.26, 0.68], [0, 0.04, 2.65]);
      kit.post('roof', [0.37, 1.32], [-0.35, 0.64, 2.65], { lean: -TURN, sides: 8 });
      kit.post('brass', [0.15, 0.48, 0.23], [0.65, 0.94, 2.65], { sides: 8 });
      kit.box('wall', [0.76, 0.98, 0.69], [-0.59, 0.28, 2.65]);
      kit.box('glass', [0.52, 0.42, 0.71], [-0.59, 0.68, 2.65]);
      kit.box('roof', [0.97, 0.14, 0.92], [-0.59, 1.26, 2.65]);
      for (const x of [-0.7, 0, 0.7]) kit.post('brass', [0.23, 0.1], [x, 0.26, 3], { tilt: TURN, sides: 8 });
    });
    return { turn: 0.16 };
  },
  // A reference library with a ribbon between the pages.
  kit => {
    book(kit, 'lead', [4.8, 0.44, 4.2], [-0.18, 0, 0.38], -0.22);
    book(kit, 'leaf.0', [4.5, 0.38, 3.78], [-0.36, 0.44, 0.17], 0.1);
    card(kit, 'brass', [[-1.1, 0.42, 2], [-0.54, 0.42, 2], [-0.54, 0.03, 3.35], [-1.1, 0.03, 3.35]]);
    return { at: [-0.36, 0.82, 0.17], turn: 0.1, scale: 0.94 };
  },
];

// ── Old Town ─────────────────────────────────────────────────────────────────────────────────────

/** It flies too high for the lamps, so it has a light of its own. */
const LANTERN = { glow: 0.3 };

/** The largest crane in town flies over a stack of books. */
export function landmark(kit) {
  kit.slab('cloth', page(HALF - 0.02), 0.03);
  // Gilt tooling around the keepsakes, like the dial of a clock.
  const border = page(4.12);
  const ticks = Array.from({ length: 60 }, (_, i) => [i % 5 ? 3.04 : 2.75, 3.2].map(radius => {
    const [x, , z] = spot(i * TAU / 60, radius);
    return [x, z];
  }));
  print(kit, [[...border, border[0]], ...ticks], { color: 'brass', wide: 0.065, y: 0.042 });
  kit.shade([5.6, 5], [0.1, 0.05, 0.1], 0.42);
  book(kit, 'roof', [3.6, 0.56, 2.9], [0, 0, 0], 0.16);
  book(kit, 'lead', [3.1, 0.42, 2.5], [-0.05, 0.56, 0], -0.1);
  book(kit, 'leaf.1', [2.7, 0.5, 2.1], [0, 0.98, 0], 0.3);
  // Fixed to the book, with room at the top for the raised wing tips.
  kit.group({ turn: FRONT }, () => {
    kit.ring('brass', [2.95, 0.13], [0, 3.9, -1.12], { sides: 48, tilt: 1.25, glow: 0.32 });
    kit.post('lead', [0.5, 0.14, 0.4], [0, 1.48, 0], { sides: 16 });
    kit.post('brass', [0.32, 0.12, 0.2], [0, 1.62, 0], { sides: 16 });
    kit.bar('brass', [0, 1.7, 0], [0, 3.4, 0], 0.075);
  });
  // Face the open edge so the beak stays clear of the wire binding.
  kit.moving({ at: [0, 3.2, 0], turn: TURN + 0.15, scale: 2.4 }, bird => {
    crane(bird, 'lantern', LANTERN);
    for (const side of [-1, 1]) {
      bird.moving({ at: [side * SHOULDER[0], SHOULDER[1], 0] }, feathers => wing(feathers, 'lantern', side, LANTERN), (feathers, t) => {
        feathers.rotation.z = side * (0.16 + Math.sin(t * 1.1) * 0.24);
      });
    }
  }, (bird, t) => {
    bird.position.y = Math.sin(t * 1.1 - 1.2) * 0.05;
    bird.rotation.y = -Math.sin(t * 0.17) * 0.23;
  });
  kit.light('light', 6.5, [1.6, 2.4, 1.6], { strength: 0.82, day: 0 });
}

/** Whatever merged is folded into a crane. */
export function keepsake(kit, { index = 0 }) {
  const color = ['wall', 'leaf.1', 'lantern'][index % 3];
  kit.post('brass', [0.38, 0.065], [0, 0, 0], { sides: 8 });
  kit.group({ at: [0, 0.065, -0.02], scale: 0.62 }, () => {
    crane(kit, color);
    for (const side of [-1, 1]) kit.group({ at: [side * SHOULDER[0], SHOULDER[1], 0], lean: side * 0.42 }, () => wing(kit, color, side));
  });
}

// ── Pages ────────────────────────────────────────────────────────────────────────────────────────

const HALF = 4.8;
/** How much of a page is folded over in the front. */
const EAR = 1.5;
/** Three clipped corners and a dog-ear. */
const page = h => [[-h, -h + 0.28], [-h + 0.28, -h], [h - 0.28, -h], [h, -h + 0.28], [h, h - EAR], [h - EAR, h], [-h + 0.28, h], [-h, h - 0.28]];

/** Lines to write on, or squares. */
function lines(kit) {
  const rules = [];
  if (kit.chance(0.5)) {
    for (let z = -3.4; z < 4.3; z += 0.72) rules.push([[-3.98, z], [z > 3.2 ? 2.6 : 4.4, z]]);
    print(kit, [[[-3.4, -4.4], [-3.4, 4.4]]], { color: 'leaf.1', y: 0.018 });
  } else {
    for (let along = -4; along <= 4; along++) {
      const far = along > 3.2 ? 2.6 : 4.4;
      rules.push([[-4, along], [far, along]], [[along, -4.4], [along, far]]);
    }
  }
  print(kit, rules);
}

/** What a building is cut from: a box laid flat, with dashes where it folds, tabs to glue and a mark in every corner of the page. */
function pattern(kit) {
  const line = { color: 'cut', wide: 0.065 };
  kit.group({ at: [1.6, 0, 1.6], turn: FRONT, scale: 0.78 }, () => {
    const paths = [
      [[-2, -0.5], [-1, -0.5], [-1, -1.5], [0, -1.5], [0, -0.5], [2, -0.5], [2, 0.5], [1, 0.5], [1, 1.5], [0, 1.5], [0, 0.5], [-2, 0.5], [-2, -0.5]],
      [[2, -0.5], [2.24, -0.3], [2.24, 0.3], [2, 0.5]],
      [[-1, -1.5], [-0.8, -1.74], [-0.2, -1.74], [0, -1.5]],
      [[0, 1.5], [0.2, 1.74], [0.8, 1.74], [1, 1.5]],
    ];
    for (const [from, to] of [[[-1, -0.5], [-1, 0.5]], [[0, -0.5], [0, 0.5]], [[1, -0.5], [1, 0.5]], [[-1, -0.5], [0, -0.5]], [[0, 0.5], [1, 0.5]]]) {
      for (let i = 0; i < 4; i++) paths.push([between(from, to, (i + 0.2) / 4), between(from, to, (i + 0.8) / 4)]);
    }
    print(kit, paths, line);
  });
  print(kit, [[-4, 4.4], [4.4, -4.4], [-4, -4.4]].map(([x, z]) => [[x, z * 0.86], [x, z], [x * 0.86, z]]), line);
}

/** The front of a parcel, a relief map or a star chart. Leave the middle for the pop-up. */
function illustration(kit, paper) {
  if (paper === 'kraft') {
    const tape = [];
    for (let x = -3.9; x < 3.8; x += 0.7) {
      for (const z of [-4.4, 4.05]) if (z < 0 || x < 2.8) tape.push([[x, z], [x + 0.34, z + 0.35]]);
    }
    print(kit, tape, { color: 'cloth', wide: 0.23 });
    print(kit, [0, 1, 2].map(i => [[1.2, 2.45 + i * 0.3], [3.75 - i * 0.34, 2.45 + i * 0.3]]), { color: 'frame', wide: 0.08 });
    return;
  }
  if (paper === 'atlas') {
    const contours = [];
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
      const x = 4.12 - i * 0.51;
      contours.push([[x, -4.4], [x - 0.7, -2.7], [x - 0.4, -1.3], [x - 1.3, 0.4], [x - 1.1, 1.8], [x - 2.8, 4.4]]
        .map(([a, b]) => [a * side, b * side]));
    }
    print(kit, contours, { color: 'ground', wide: 0.09 });
    return;
  }
  const stars = [[[-3.8, 0.6], [-3, 2.9], [-1.2, 3.7], [0.6, 2.65], [2.4, 3.5]], [[0.9, -3.9], [3.3, -3.1], [2.7, -1.5], [3.9, 0.2]]];
  print(kit, stars, { color: 'cut' });
  print(kit, stars.flat().flatMap(([x, z]) => [[[x - 0.2, z], [x + 0.2, z]], [[x, z - 0.2], [x, z + 0.2]]]), { color: 'brass', wide: 0.12, y: 0.018 });
}

export function verge(kit) {
  kit.group({ at: [-3.95, 0, 1.16] }, () => slotted(kit, kit.pick(CROWNS), 1.22));
  kit.group({ at: [3.7, 0, -1.9] }, () => fir(kit, .88));
  kit.group({ at: [3.68, .04, 1.5], turn: -.4 }, clip);
}

/** A pad on the desk. Nobody has written on its first page yet, or somebody builds on it. */
export function ground(kit, { wild: empty, miniature }) {
  kit.tile('cover', 0.25, DESK, { grow: 0.16, turn: kit.random(-0.015, 0.015) });
  for (let i = 0; i < 3; i++) kit.tile('sheet', 0.16, DESK + 0.25 + i * 0.16, { grow: 0.02, turn: kit.random(-0.022, 0.022), shade: i === 1 ? 0.8 : 1 });
  const paper = miniature ? 'ground' : kit.pick(['ground', 'ground', 'kraft', 'atlas', 'chart']);
  kit.group({ turn: miniature ? 0 : kit.pick([0, TURN, -TURN, Math.PI]) }, () => {
    kit.slab(paper, page(HALF), 0.12, [0, -0.12, 0]);
    if (paper === 'ground') (empty ? lines : pattern)(kit);
    else illustration(kit, paper);

    // Sketchpads have wire loops. A book gets a cloth spine with gold bands.
    kit.box(paper === 'chart' ? 'lead' : 'cover', [0.54, 0.07, 9.2], [-4.55, -0.02, 0]);
    if (empty && paper !== 'chart' && paper !== 'kraft') {
      for (const z of [-3.35, -2.74, 2.74, 3.35]) {
        kit.bar('brass', [-5.04, -0.65, z], [-5.04, 0.18, z], 0.13);
        kit.bar('brass', [-5.1, 0.18, z], [-4.37, 0.18, z], 0.13);
        kit.bar('brass', [-4.43, 0.18, z], [-4.43, 0, z], 0.13);
      }
    } else {
      for (const z of [-3.85, 3.85]) kit.box('brass', [0.56, 0.07, 0.13], [-4.55, 0, z]);
    }
    const near = HALF - EAR;
    const fold = [near + 0.1, 0.46, near + 0.1];
    const seam = [HALF - EAR / 2, 0.12, HALF - EAR / 2];
    card(kit, empty ? 'leaf.1' : 'roof', [[near, 0.02, HALF], seam, fold]);
    card(kit, empty ? 'leaf.0' : 'roof', [seam, [HALF, 0.02, near], fold], { shade: 0.78 });
  });
}
