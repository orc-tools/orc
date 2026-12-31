// What grows on the reef, and what sank there. Everything stands on y = 0. A
// town has hundreds of these, so each is made of as few faces as it can be.
import { dapple } from '/js/townlet-ground.js';
import { between, chain, fish, FRONT, jelly, limb, scallop, spot, starfish, TAU, towards, TURN } from './cast.js';

// ── Corals ───────────────────────────────────────────────────────────────────────────────────────

/** A coral like a table, `radius` wide to each side, with its top at `tall`. Its rim glows a little at night. */
export function table(kit, color, radius, tall, at = [0, 0, 0]) {
  kit.group({ at }, () => {
    const deep = Math.min(tall, radius * 0.5);
    const outline = size => Array.from({ length: 10 }, (_, i) => {
      const [x, , z] = spot((i / 10) * TAU, radius * size * kit.random(0.9, 1.04));
      return [x, z];
    });
    if (tall > deep) kit.post(color, [radius * 0.3, tall - deep, radius * 0.24], [0, 0, 0], { sides: 5, shade: 0.7 });
    kit.post(color, [radius * 0.24, deep, radius * 0.9], [0, tall - deep, 0], { sides: 9, shade: 0.76 });
    kit.slab(color, outline(1), 0.13, [0, tall - 0.03, 0]);
    kit.slab(color, outline(0.7), 0.05, [0, tall + 0.1, 0], { shade: 1.12 });
    const nubs = Math.round(radius * 9);
    for (let i = 0; i < nubs; i++) kit.cone('cream', [0.075, 0.11], spot((i / nubs) * TAU, radius * 0.92, tall + 0.09), { sides: 4, lit: 'gleam' });
  });
}

/** Staghorn: fingers that fork, pale at the tips. */
export function staghorn(kit, color, size) {
  for (let i = 0; i < 6; i++) {
    const angle = (i / 5) * TAU + kit.random(-0.3, 0.3);
    const [far, tall] = i === 5 ? [0.06, 0.95] : [kit.random(0.42, 0.6), kit.random(0.5, 0.8)];
    const knee = spot(angle, far * size * 0.55, tall * size * 0.5);
    limb(kit, color, [0, 0, 0], knee, [0.1 * size, 0.085 * size], { sides: 3, shade: 0.86 });
    for (const [aside, reach] of [[0, 1], [i % 2 ? 0.8 : -0.8, 0.88]]) {
      const tip = spot(angle + aside, far * size * reach, tall * size * reach);
      limb(kit, color, knee, tip, [0.085 * size, 0.05 * size], { sides: 3 });
      kit.cone('cream', [0.055 * size, 0.17 * size], tip, { sides: 3, lit: 'gleam', ...towards(knee, tip) });
    }
  }
}

/** A sea fan, and a smaller one across it, so there is something to see from every side. */
export function seaFan(kit, color, size) {
  for (const [turn, share] of [[FRONT, 1], [FRONT + 1.35, 0.76]]) {
    kit.group({ at: [0, 0.001, 0], turn, scale: size * share, sway: 0.035 }, () => {
      limb(kit, color, [0, 0, 0], [0.02, 0.5, 0], [0.09, 0.06], { sides: 3, shade: 0.7 });
      for (const [x, y, wide, tall] of [[0, 1.02, 0.46, 0.48], [-0.5, 0.94, 0.36, 0.42], [0.52, 1, 0.36, 0.42], [-0.27, 1.42, 0.32, 0.34], [0.26, 1.5, 0.3, 0.32]]) {
        kit.ball(color, [wide, tall, 0.06], [x, y, 0], { detail: 0, shade: 0.98 + y * 0.05 });
      }
      for (const [x, y] of [[-0.66, 1.1], [0.68, 1.16], [-0.26, 1.58], [0.26, 1.64]]) kit.bar(color, [0, 0.42, 0.05], [x, y, 0.05], 0.06, { sides: 3, shade: 0.72 });
    });
  }
}

/** Red coral, all twigs. */
export function redCoral(kit, size, color = 'red') {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.03 }, () => {
    for (let i = 0; i < 6; i++) {
      const [angle, wide] = [(i / 6) * TAU + 0.3, kit.random(0.34, 0.6)];
      const knee = spot(angle, wide * 0.5, kit.random(0.34, 0.5));
      kit.bar(color, [0, 0, 0], knee, 0.11, { sides: 3, shade: 0.84 });
      for (const side of [-0.55, 0.1, 0.6]) kit.bar(color, knee, spot(angle + side, wide * (1.05 - Math.abs(side) * 0.3), knee[1] + kit.random(0.32, 0.62)), 0.075, { sides: 3 });
    }
  });
}

/** Brain coral, with a small one that has started beside it. */
export function brain(kit, color, size) {
  kit.ball(color, [size, size * 0.78, size * 0.94], [0, size * 0.26, 0], { turn: size * 9, detail: 1 });
  kit.ball(color, size * 0.4, [size * 0.86, size * 0.12, size * 0.42], { detail: 0, shade: 1.14 });
}

/** Sponges like the pipes of an organ. */
function pipes(kit, color, size) {
  for (const [angle, far, tall, wide] of [[0.4, 0.2, 1.05, 0.18], [2.1, 0.24, 0.8, 0.16], [3.6, 0.22, 1.35, 0.19], [5.2, 0.28, 0.58, 0.15]]) {
    const foot = spot(angle, far * size);
    kit.post(color, [wide * size * 0.72, tall * size, wide * size], foot, { sides: 5, shade: 0.92 + tall * 0.1 });
    kit.post('dark', [wide * size * 0.62, 0.02], [foot[0], tall * size, foot[2]], { sides: 5, lit: 'gleam' });
  }
}

/** An anemone. The tips of its arms glow at night. */
export function anemone(kit, color, size) {
  kit.post(color, [size * 0.34, size * 0.26, size * 0.5], [0, 0, 0], { sides: 7, shade: 0.7 });
  kit.group({ at: [0, size * 0.24, 0], sway: 0.16 }, () => {
    for (let i = 0; i < 11; i++) {
      const [angle, share] = [i * 2.4, Math.sqrt((i + 0.3) / 11)];
      const [foot, tip] = [spot(angle, size * share * 0.36), spot(angle, size * share * 0.72, size * (0.62 - share * 0.36))];
      limb(kit, color, foot, tip, [size * 0.055, size * 0.085], { sides: 3, shade: 0.92 + (i % 3) * 0.08 });
      kit.cone('cream', [size * 0.1, size * 0.12], tip, { sides: 4, lit: 'lure' });
    }
  });
}

/** A few small fish that keep to one place in the current. */
function shoal(kit, color, count, [x, y, z], spread = 0.6, size = 0.26) {
  kit.group({ at: [x, 0.001, z], sway: 0.09 }, () => {
    const turn = kit.random(-0.4, 1.6);
    for (let i = 0; i < count; i++) {
      const [sx, , sz] = spot(i * 2.4, spread * Math.sqrt((i + 0.4) / count));
      kit.group({ at: [sx, y + kit.random(-0.3, 0.3), sz], turn: turn + kit.random(-0.25, 0.25) }, () => fish(kit, color, size * kit.random(0.85, 1.15)));
    }
  });
}

// ── Plants ───────────────────────────────────────────────────────────────────────────────────────

/** One strand of kelp. Its leaves go around it, and it leans with the current. */
function kelp(kit, tall) {
  kit.group({ at: [0, 0.001, 0], turn: kit.random(0, TAU), sway: 0.045 }, () => {
    const steps = Math.round(tall / 0.42);
    const at = i => [Math.sin(i * 0.7) * 0.1 + i * 0.02, (i / steps) * tall, 0];
    for (let i = 0; i < steps; i++) {
      kit.bar('kelp', at(i), at(i + 1), 0.075, { sides: 3, shade: 0.8 });
      const long = 0.62 * (1 - (i / steps) * 0.4);
      for (const side of [-1, 1]) kit.cone('kelp', [0.12, long], at(i + 1), { sides: 3, turn: i * 1.1, lean: side * -(0.95 - (i / steps) * 0.4), shade: 0.9 + ((i + side) % 3) * 0.1 });
    }
  });
}

/** A tuft of sea grass. */
export function grass(kit, size) {
  kit.group({ at: [0, 0.001, 0], sway: 0.14 }, () => {
    for (let i = 0; i < 9; i++) {
      kit.cone('grass', [0.065 * size, kit.random(0.5, 1.05) * size], spot(i * 2.4, size * 0.12 * Math.sqrt(i)), { sides: 3, lean: kit.random(-0.3, 0.3), tilt: kit.random(-0.3, 0.3), shade: 0.88 + (i % 3) * 0.12 });
    }
  });
}

const small = [
  kit => seaFan(kit, kit.pick(['pink', 'pink', 'violet', 'red']), kit.random(0.76, 1)),
  kit => staghorn(kit, kit.pick(['lime', 'lime', 'teal']), kit.random(0.95, 1.25)),
  kit => redCoral(kit, kit.random(0.9, 1.25), kit.pick(['red', 'red', 'magenta'])),
  kit => {
    const color = kit.pick(['teal', 'magenta', 'violet']);
    brain(kit, color, kit.random(0.44, 0.6));
    kit.group({ at: [-0.42, 0, 0.42] }, () => grass(kit, 0.7));
  },
  kit => pipes(kit, kit.pick(['violet', 'magenta', 'lilac']), kit.random(0.9, 1.15)),
  kit => {
    anemone(kit, kit.pick(['amber', 'pink', 'amber']), kit.random(0.72, 0.92));
    kit.group({ at: [0.25, 0.86, 0.3], turn: 0.4 }, () => fish(kit, 'fish.2', 0.34));
  },
  kit => {
    table(kit, kit.pick(['lilac', 'lilac', 'pink']), kit.random(0.6, 0.78), kit.random(0.5, 0.8));
    shoal(kit, 'fish.2', 3, [0, 1.3, 0], 0.5, 0.3);
  },
  kit => {
    for (const [x, z, size] of [[0, 0, 1.05], [0.42, 0.24, 0.8], [-0.3, 0.38, 0.7]]) kit.group({ at: [x, 0, z] }, () => grass(kit, size));
    starfish(kit, 'amber', 0.32, [0.2, 0, 0.72], { turn: 1 });
  },
  kit => {
    for (const [x, z, tall] of [[0, 0, 2.6], [0.4, 0.3, 1.9], [-0.34, 0.28, 1.5]]) kit.group({ at: [x, 0, z] }, () => kelp(kit, tall));
  },
];

// ── What takes more room ─────────────────────────────────────────────────────────────────────────

/** A jar that somebody lost, on its side unless it is told to stand. */
function jar(kit, { lying = true } = {}) {
  kit.group(lying ? { at: [0, 0.3, 0], tilt: TURN - 0.2 } : {}, () => {
    kit.spun('clay', [[0.12, 0], [0.34, 0.32], [0.38, 0.62], [0.2, 0.92], [0.14, 1.06], [0.22, 1.14]], [0, 0, 0], { sides: 9 });
    kit.post('dark', [0.17, 0.02], [0, 1.14, 0], { sides: 9 });
    kit.spun('cream', [[0.365, 0], [0.39, 0.06], [0.375, 0.12]], [0, 0.5, 0], { sides: 9 });
    for (const side of [-1, 1]) chain(kit, 'clay', [[[side * 0.16, 1, 0], 0.045], [[side * 0.38, 0.98, 0], 0.045], [[side * 0.33, 0.7, 0], 0.045]], { sides: 4 });
  });
}

/** The anchor of a large ship. */
function anchor(kit) {
  kit.group({ at: [0, -0.2, 0], turn: FRONT, lean: 0.36 }, () => {
    limb(kit, 'iron', [0, 0.2, 0], [0, 2.7, 0], [0.13, 0.1]);
    kit.bar('beam', [-0.72, 2.2, 0], [0.72, 2.2, 0], 0.17);
    kit.ring('iron', [0.24, 0.1], [0, 2.92, 0], { tilt: TURN, sides: 9 });
    for (const side of [-1, 1]) {
      chain(kit, 'iron', [[[0, 0.24, 0], 0.14], [[side * 0.62, 0.42, 0], 0.12], [[side * 1.02, 0.95, 0], 0.08]]);
      kit.cone('iron', [0.24, 0.46], [side * 0.98, 0.86, 0], { sides: 4, lean: side * -0.35 });
    }
  });
}

const large = [
  // Tables, one above the other, where the small fish live.
  kit => {
    table(kit, 'lilac', 1.3, 1, [-0.35, 0, -0.3]);
    table(kit, 'pink', 0.9, 1.9, [-0.62, 0, -0.55]);
    table(kit, 'lilac', 0.74, 0.55, [0.95, 0, 0.6]);
    kit.group({ at: [0.9, 0, -0.75] }, () => staghorn(kit, 'lime', 1.3));
    kit.group({ at: [-0.2, 0, 1.2] }, () => anemone(kit, 'amber', 0.9));
    shoal(kit, 'fish.2', 8, [0.35, 1.8, 0.45], 0.85, 0.3);
  },
  // A bed of kelp.
  kit => {
    for (let i = 0; i < 8; i++) {
      const [x, , z] = spot(i * 2.4, 0.56 * Math.sqrt(i) + 0.1);
      kit.group({ at: [x, 0, z] }, () => kelp(kit, kit.random(2.8, 4.6)));
    }
    shoal(kit, 'fish.0', 5, [0.6, 2, 0.8], 0.8, 0.36);
  },
  // Somebody lost an anchor.
  kit => {
    anchor(kit);
    for (let i = 0; i < 5; i++) kit.ring('iron', [0.17, 0.085], [0.55 + i * 0.25, 0.08, 0.6 + Math.sin(i) * 0.24], { tilt: i % 2 ? TURN - 0.3 : 0.2, turn: i * 0.5, sides: 6 });
    kit.group({ at: [-0.95, 0, 0.5] }, () => redCoral(kit, 1.05));
    kit.group({ at: [-0.5, 0, -0.9] }, () => seaFan(kit, 'pink', 1));
  },
  // An arch, and a way through it.
  kit => {
    kit.group({ turn: FRONT + 0.3 }, () => {
      const way = [[-1.35, 0, 0], [-1.2, 1, 0], [-0.55, 1.75, 0], [0.35, 1.8, 0], [1.05, 1.15, 0], [1.3, 0, 0]];
      way.slice(1).forEach((to, i) => {
        limb(kit, 'rock', way[i], to, [0.56 - i * 0.03, 0.54 - i * 0.03], { sides: 7, shade: 0.96 + (i % 2) * 0.08 });
        kit.ball('rock', [0.56, 0.52, 0.5], to, { detail: 1, shade: 1.02 });
      });
      for (const [i, color, size] of [[1, 'teal', 0.34], [2, 'magenta', 0.36], [4, 'violet', 0.32]]) kit.group({ at: way[i].map((v, k) => v + [0, 0.26, 0.24][k]) }, () => brain(kit, color, size));
      kit.group({ at: [0, 2.2, 0] }, () => staghorn(kit, 'lime', 0.8));
      kit.group({ at: [-1.7, 0, 0.62] }, () => pipes(kit, 'violet', 1));
    });
    shoal(kit, 'fish.0', 6, [0.2, 0.9, 0.2], 0.9, 0.34);
  },
  // Jars from a ship that never arrived.
  kit => {
    for (const [x, z, turn] of [[-0.7, 0.2, 0.9], [0.62, -0.5, 2.4]]) kit.group({ at: [x, 0, z], turn }, () => jar(kit));
    kit.group({ at: [-0.35, -0.12, -0.95], scale: 1.15 }, () => jar(kit, { lying: false }));
    kit.group({ at: [0.75, 0.05, 0.75], turn: 0.7 }, () => scallop(kit, 'pink', 0.66));
    kit.group({ at: [0.1, 0, -0.2] }, () => grass(kit, 1.2));
    kit.group({ at: [-1.35, 0, 0.95] }, () => anemone(kit, 'amber', 0.85));
  },
  // Sea nettles on their way to nowhere.
  kit => {
    for (const [x, y, z, size] of [[-0.5, 2.5, -0.3, 0.62], [0.75, 1.75, 0.35, 0.44], [0.1, 3.5, 0.5, 0.36]]) {
      kit.group({ at: [x, 0.001, z], sway: 0.05 }, () => kit.group({ at: [0, y, 0], lean: kit.random(-0.2, 0.2), tilt: 0.15 }, () => jelly(kit, 'nettle', size, { glow: 0.5 })));
    }
    kit.light('gleam', 3.4, [0, 1.6, 0.2], { strength: 0.42, halo: 2.2, day: 0 });
    kit.group({ at: [-1.1, 0, 0.7] }, () => brain(kit, 'teal', 0.52));
    kit.group({ at: [1.1, 0, -0.7] }, () => pipes(kit, 'violet', 0.9));
    kit.group({ at: [0.3, 0, 1.2] }, () => grass(kit, 0.9));
  },
];

/** Leave stretches of bare rock between the big colonies. */
export function grow(kit, room) {
  if (room > 1.6) {
    const colony = kit.pick(large);
    kit.group({ scale: kit.random(1.08, 1.36) }, () => colony(kit));
  } else if (kit.chance(0.7)) {
    kit.pick(small)(kit);
  }
}

// ── Settlements ──────────────────────────────────────────────────────────────────────────────────

// In each bay the tallest outcrop stands on the far side, opposite the house.
// The near shore is for the crew, the signal clam and the other signs of work.
const bays = [
  // A stand of kelp beside a pale sandbar.
  (kit, side) => {
    dapple(kit, 'moss', 0, 4.48, [0, 0, 0], { sides: 12 });
    dapple(kit, 'shoal', 1, 3.4, [-side, 0, 0.5], { sides: 9 });
    dapple(kit, 'sand', 2, 2.6, [-side * 1.2, 0, -0.8], { sides: 10 });
    dapple(kit, 'sand', 3, 1.78, [side * 0.1, 0, 2.4], { sides: 8 });
    for (const [x, z, height] of [[2.2, -3.25, 2.1], [3, -2.7, 3.8], [3.6, -1.8, 2.7]]) {
      kit.group({ at: [x * side, 0, z] }, () => kelp(kit, height * kit.random(0.88, 1.18)));
    }
    shoal(kit, 'fish.0', 5, [side * 2.8, 1.6, -1.6], 0.94, 0.48);
    seaGlass(kit, [-side, 0, 0.8], [side * 0.62, 0, 4.1], 9);
  },
  // A salvage wharf. The planks end in a sheltered pool.
  (kit, side) => {
    dapple(kit, 'sand', 0, 3.68, [0, 0, -0.95], { sides: 13 });
    dapple(kit, 'shoal', 1, 2.95, [-side * 1.16, 0, 1.48], { sides: 10 });
    dapple(kit, 'shallow', 2, 2.26, [-side * 1.22, 0, 1.8], { sides: 11 });
    kit.group({ at: [0, 0, 0.4], turn: -side * kit.random(0.28, 0.64) }, () => {
      for (let i = 0; i < 9; i++) kit.box('driftwood', [kit.random(1.45, 1.7), 0.046, 0.39], [0, 0, i * 0.44], { turn: kit.random(-0.025, 0.025), shade: 0.9 + (i % 3) * 0.1 });
      for (const x of [-0.72, 0.72]) {
        kit.post('wood', [0.13, 0.5], [x, 0, 3.52], { sides: 6 });
        kit.post('rope', [0.15, 0.12], [x, 0.3, 3.52], { sides: 6 });
      }
    });
    kit.group({ at: [3.2 * side, 0, -2.1], turn: -FRONT, scale: 1.1 }, () => anchor(kit));
    starfish(kit, 'amber', 0.62, [side * 1.2, 0.04, 3.5]);
  },
  // Rose terraces spill over the lip of the reef.
  (kit, side) => {
    dapple(kit, 'lilac', 0, 3.85, [side * 0.8, 0, -0.46], { sides: 11 });
    dapple(kit, 'sand', 1, 3.1, [-side * 0.96, 0, 0.62], { sides: 12 });
    for (const [x, z, wide, high] of [[2.62, -3, 1.32, 1.72], [3.6, -1.75, 1.16, 0.85], [3.96, -0.28, 0.76, 0.36]]) {
      table(kit, high > 1 ? 'pink' : 'lilac', wide, high, [x * side, 0, z]);
    }
    kit.group({ at: [side * 2.62, 1.84, -3], turn: -FRONT }, () => seaFan(kit, 'magenta', 0.9));
    for (const [x, z, size] of [[-2.25, 3.46, 0.72], [-1.2, 3.86, 0.48], [0.44, 4, 0.32]]) starfish(kit, 'pink', size, [side * x, 0.04, z], { turn: z });
  },
  // Warm springs. Each vent has a dark throat and a luminous lip.
  (kit, side) => {
    dapple(kit, 'stone', 0, 4.5, [0, 0, 0], { sides: 9 });
    dapple(kit, 'path', 1, 3.3, [-side * 0.62, 0, -1], { sides: 10 });
    for (const [x, z, radius] of [[2.62, -2.22, 1.6], [-1.9, 2.34, 1.78], [1.16, 3.16, 1.18]]) {
      ['shoal', 'shallow', 'glimmer'].forEach((color, i) => dapple(kit, color, 2 + i, radius * (1 - i * 0.23), [side * x, 0, z], { sides: 9 }));
    }
    kit.group({ at: [side * 2.96, 0, -2.5], scale: kit.random(1.8, 2.55) }, () => pipes(kit, 'violet', 1));
    kit.group({ at: [-side * 3.18, 0, -1.96] }, () => pipes(kit, 'magenta', 1.34));
    kit.smoke('bubble', [side * 2.96, 2.45, -2.5], { size: 0.12, height: 1.8, count: 4, speed: 0.11, glow: 0.45 });
  },
  // The last standing colonnade of a drowned city, and its broken causeway.
  (kit, side) => {
    dapple(kit, 'sand', 0, 4.38, [0, 0, 0], { sides: 13 });
    dapple(kit, 'path', 1, 2.7, [side * 1.56, 0, -1.1], { sides: 9 });
    kit.group({ at: [side * 2.75, 0, -2.68], turn: -side * 0.46 }, () => {
      for (const x of [-0.88, 0.88]) {
        kit.post('wall', [0.33, 2.62, 0.25], [x, 0, 0], { sides: 8 });
        for (const y of [0.12, 2.42]) kit.post('brass', [0.38, 0.14], [x, y, 0], { sides: 8 });
      }
      kit.box('wall', [2.82, 0.32, 0.94], [0, 2.56, 0]);
      kit.gable('teal', [3.02, 0.64, 1.1], [0, 2.88, 0]);
      kit.bar('brass', [-1.52, 2.9, 0.56], [1.52, 2.9, 0.56], 0.08);
      kit.ball('pearl', 0.18, [0, 3.1, 0.54], { detail: 0, glow: 0.62 });
      kit.group({ at: [side, 0, 0.42] }, () => redCoral(kit, 1.32, 'pink'));
    });
    for (let i = 0; i < 6; i++) kit.post('stone', [0.36, 0.06], [side * Math.sin(i * 0.8), 0, 0.56 + i * 0.73], { sides: 6, turn: i, shade: 1 + (i % 2) * 0.12 });
    kit.group({ at: [-side * 2.8, 0, -2.2], turn: side * 0.6 }, () => jar(kit));
  },
];

/** Ground is seeded by position. Draw the bay from the run's own kit, back at the plot centre. */
export function bay(kit, side) {
  kit.group({ at: [0.8, 0, 0.8], turn: FRONT }, () => kit.pick(bays)(kit, side));
}

// ── The reef itself ──────────────────────────────────────────────────────────────────────────────

/** Bays and heads around a plot, so no two have the same coast: the way out from its middle for any angle. */
export function coast(kit, radius) {
  const count = kit.pick([3, 4, 5]);
  const heads = Array.from({ length: count }, (_, i) => {
    const wide = kit.random(1.25, 2.35);
    return { angle: ((i + kit.random(0.16, 0.84)) / count) * TAU, far: kit.random(4.95, 5.84) - wide, wide };
  });
  const reach = angle => heads.reduce((most, head) => {
    const [along, aside] = [Math.cos(angle - head.angle) * head.far, Math.sin(angle - head.angle) * head.far];
    return Math.abs(aside) < head.wide ? Math.max(most, along + Math.sqrt(head.wide ** 2 - aside ** 2)) : most;
  }, radius);
  return { heads, reach };
}

/** What lives around the edge, below the sand: a crust of shelves, brains and pipes. */
export function crust(kit, reach) {
  // Only the half that can be seen. It starts and ends where the edge turns away.
  for (let i = 0; i < 13; i++) {
    const angle = FRONT + ((i + kit.random(-0.3, 0.3)) / 12 - 0.5) * 3.7;
    const color = kit.pick(['lilac', 'lilac', 'pink', 'teal', 'magenta', 'violet', 'lime']);
    const [far, y] = [reach(angle), kit.random(-0.62, -0.42)];
    if (i % 3 === 0) {
      const wide = kit.random(0.76, 1.1);
      kit.cone(color, [wide, 0.6], spot(angle, far - 0.16, y + 0.18), { sides: 8, turn: i, tilt: Math.PI, glow: 0.26 });
    } else if (i % 3 === 1) {
      const size = kit.random(0.46, 0.7);
      kit.ball(color, [size, size * 0.86, size], spot(angle, far - 0.12, y - 0.06), { detail: 0, turn: i });
    } else {
      for (const [side, tall] of [[-0.07, 0.62], [0.03, 0.86], [0.1, 0.5]]) kit.post(color, [0.12, tall, 0.17], spot(angle + side * 0.8, far + 0.12 + Math.abs(side), -0.85), { sides: 4, turn: i, shade: 0.9 + tall * 0.2 });
    }
    kit.post('rock', [kit.random(0.7, 1), kit.random(0.4, 0.62), kit.random(0.34, 0.6)], spot(angle + 0.12, far - 0.14, -0.86), { sides: 4, turn: i, shade: kit.random(0.84, 1.06) });
  }
}

/** Triangles that lie flat and look up, in the form in which the kit takes a geometry of three.js. */
function flat(triangles) {
  const corners = triangles.flatMap(([a, b, c]) => ((b[2] - a[2]) * (c[0] - a[0]) > (b[0] - a[0]) * (c[2] - a[2]) ? [a, b, c] : [a, c, b]));
  const read = corner => ({ count: corners.length, getX: i => corner(i)[0], getY: i => corner(i)[1], getZ: i => corner(i)[2] });
  return { attributes: { position: read(i => corners[i]), normal: read(() => [0, 1, 0]) } };
}

/**
 * Light that has come through the waves: a net with wide knots and thin threads,
 * for as far as `within` says.
 */
export function net(kit, color, within) {
  // The knots are the corners of a comb, pushed out of their places. Every other one points the other way.
  const size = 1.2;
  const knots = new Map();
  const knot = (x, z) => {
    const name = `${x.toFixed(1)},${z.toFixed(1)}`;
    if (!knots.has(name)) knots.set(name, { at: [x + kit.random(-0.36, 0.36), 0.036, z + kit.random(-0.36, 0.36)], wide: kit.random(0.05, 0.18) });
    return knots.get(name);
  };
  const faces = [];
  const [ox, , oz] = spot(kit.random(0, TAU), kit.random(0, 1));
  for (let row = -3; row <= 3; row++) {
    for (let column = -4; column <= 4; column++) {
      for (const way of [1, -1]) {
        const [x, z] = [ox + size * Math.sqrt(3) * (column + (row % 2) / 2), oz + size * (1.5 * row - way / 2)];
        const { at, wide } = knot(x, z);
        if (!within(at)) continue;
        const threads = [TURN, TURN + TAU / 3, TURN - TAU / 3].map(angle => {
          const [dx, , dz] = spot(angle, size * way);
          const other = knot(x + dx, z + dz);
          const end = between(at, other.at, 0.5);
          // Only the brightest knots join. Elsewhere the light tapers to a point.
          const width = wide + other.wide;
          return { end, angle: Math.atan2(end[2] - at[2], end[0] - at[0]), thin: width > 0.24 && within(other.at) ? width * 0.08 : 0 };
        }).sort((one, two) => one.angle - two.angle);
        const bays = threads.map(({ angle }, i) => {
          const next = threads[(i + 1) % 3].angle + (i === 2 ? TAU : 0);
          return spot((angle + next) / 2, wide).map((v, axis) => v + at[axis]);
        });
        faces.push(bays);
        threads.forEach(({ end, angle, thin }, i) => {
          const [left, right] = [thin, -thin].map(far => spot(angle + TURN, far).map((v, axis) => v + end[axis]));
          faces.push([bays[(i + 2) % 3], left, bays[i]]);
          if (thin) faces.push([bays[(i + 2) % 3], right, left]);
        });
      }
    }
  }
  kit.mesh(color, flat(faces));
}

/** Sea glass on the sand, in a line from one spot to another. */
export function seaGlass(kit, from, to, count) {
  for (let i = 0; i < count; i++) {
    const [x, , z] = between(from, to, (i + 0.5) / count);
    kit.cone(`seaglass.${i % 4}`, [0.16, 0.1], [x + kit.random(-0.1, 0.1), 0.02, z + kit.random(-0.1, 0.1)], { turn: i, sides: 5, glow: 0.55 });
  }
}
