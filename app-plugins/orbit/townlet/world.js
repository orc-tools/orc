// Orbit: a moon base that is run from Mission Control. By night it drifts in
// deep space, lit in cyan, and amber is kept for whatever needs you. By day it
// is a plate from a 1960s flight manual, inked on cream paper. In the middle
// Gary keeps watch from his helmet, and everything that merged today stands
// around him as a satellite.
// Only the sides that face the viewer (+x and +z) get doors and windows.
import { blown, crate, dot, drawPlanLines as draft, loop, patch, solid } from '/js/townlet-draft.js';

const TURN = Math.PI / 2;
const FRONT = Math.PI / 4;
const TAU = Math.PI * 2;

/** A spot this many radians around, and this far out. */
const spot = (angle, far, y = 0) => [Math.cos(angle) * far, y, Math.sin(angle) * far];
/** Calls `draw` with `count` angles that go all the way around. */
const circle = (count, draw, from = 0) => {
  for (let i = 0; i < count; i++) draw(from + (i / count) * TAU, i);
};

function surface(corners) {
  const read = key => ({ count: corners.length, getX: i => corners[i][key][0], getY: i => corners[i][key][1], getZ: i => corners[i][key][2] });
  return { attributes: { position: read('position'), normal: read('normal') } };
}

// ── The moon ─────────────────────────────────────────────────────────────────────────────────────

const boulder = (kit, [x, y, z], size, shade = 1) => kit.ball('rock', [size, size * 0.78, size * 0.9], [x, y + size * 0.3, z], { detail: 0, turn: x * 5 + z * 3, shade });

// A broken lip of thrown rock. The gentle outer slope and steep inner wall
// catch the sun on opposite sides. The floor is a fan, with no hidden base.
const impact = (() => {
  const heights = [0.14, 0.18, 0.25, 0.16, 0.11, 0.19, 0.15, 0.23, 0.31, 0.21, 0.14, 0.22];
  const lip = heights.map((height, i) => {
    const angle = -i * TAU / heights.length;
    const ridge = spot(angle, 0.91 + height * 0.4, height);
    return {
      foot: { position: spot(angle, 1.1 + height * 1.3), normal: [0, 1, 0] },
      outer: { position: ridge, normal: spot(angle, height * 4, 1) },
      inner: { position: ridge, normal: spot(angle, -1.2, 1) },
      floor: { position: spot(angle, 0.74 + height * 0.28, 0.07), normal: spot(angle, -0.7, 1) },
    };
  });
  const centre = { position: [0, 0.05, 0], normal: [0, 1, 0] };
  const rim = [], floor = [];
  lip.forEach((a, i) => {
    const b = lip[(i + 1) % lip.length];
    rim.push(a.foot, b.foot, a.outer, a.outer, b.foot, b.outer);
    rim.push(a.inner, b.inner, a.floor, a.floor, b.inner, b.floor);
    floor.push(a.floor, b.floor, centre);
  });
  return { rim: surface(rim), floor: surface(floor) };
})();

function crater(kit, at, size) {
  kit.group({ at, turn: at[0] + at[2], scale: [size, Math.min(size, 1.2), size * 0.94] }, () => {
    kit.mesh('rim', impact.rim, [0, 0, 0], { shade: 0.91 });
    kit.mesh('crater', impact.floor);
  });
}

/** Ice from the tail of a passing object. */
function ice(kit) {
  for (const [x, z, tall, tilt, lean] of [[0, 0, 1.05, 0.05, -0.08], [0.28, 0.1, 0.7, 0.2, -0.42], [-0.24, 0.12, 0.62, 0.16, 0.4], [0.06, 0.32, 0.44, 0.5, -0.1]]) {
    kit.cone('ice', [tall * 0.2, tall], [x, 0, z], { sides: 5, tilt, lean, glow: 0.3 });
  }
  boulder(kit, [-0.4, 0, -0.1], 0.2);
  kit.light('ice', 1.6, [0.05, 0.4, 0.15], { strength: 0.5, day: 0 });
}

/** Panels in a row along x, in a frame. */
function solar(kit, cells, [wide, deep], at, look) {
  kit.group({ at, ...look }, () => {
    kit.box('metal', [cells * wide + 0.08, 0.04, deep + 0.08], [0, 0, 0]);
    for (let i = 0; i < cells; i++) {
      for (const z of [-0.25, 0.25]) kit.box('solar', [wide - 0.05, 0.03, deep / 2 - 0.05], [(i - (cells - 1) / 2) * wide, 0.03, z * deep]);
    }
  });
}

/** A bowl that listens to the sky. It looks up and to the front. */
function dish(kit, size, { at, turn = 0, tilt = 0.75 }) {
  kit.group({ at, turn, tilt }, () => {
    const at = share => share * size;
    kit.spun('hull', [[at(0.16), 0], [at(0.6), at(0.1)], [at(0.88), at(0.26)], [size, at(0.44)], [at(0.93), at(0.44)], [at(0.56), at(0.2)], [0.001, at(0.1)]], [0, 0, 0], { sides: 14 });
    circle(3, angle => kit.bar('metal', spot(angle, at(0.7), at(0.26)), [0, at(0.82), 0], 0.035));
    kit.ball('stripe', at(0.09) + 0.03, [0, at(0.84), 0], { detail: 0, lit: 'light' });
  });
}

/** A square mast of struts. It comes in pieces, so a taller one only adds to it. */
function lattice(kit, color, [x, y, z], wide, count, tall = 0.9) {
  const half = wide / 2;
  const corners = [[-half, half], [half, half], [half, -half], [-half, -half]];
  for (let i = 0; i < count; i++) {
    const [low, high] = [y + i * tall, y + (i + 1) * tall];
    corners.forEach(([dx, dz], k) => {
      const [nx, nz] = corners[(k + 1) % 4];
      kit.bar(color, [x + dx, low, z + dz], [x + dx, high, z + dz], 0.08);
      kit.bar(color, [x + dx, high, z + dz], [x + nx, high, z + nz], 0.055);
      if (k < 2) kit.bar(color, [x + dx, low, z + dz], [x + nx, high, z + nz], 0.05);
    });
  }
}

/** The kind that was here first. */
function lander(kit) {
  circle(4, angle => {
    const foot = spot(angle, 1.2, 0.05);
    kit.bar('metal', spot(angle, 0.55, 0.85), foot, 0.075);
    kit.bar('metal', spot(angle, 0.55, 0.42), foot, 0.055);
    kit.post('gold', [0.2, 0.06], [foot[0], 0, foot[2]], { sides: 8 });
  });
  kit.post('gold', [0.74, 0.5], [0, 0.42, 0], { sides: 8, turn: TAU / 16 });
  kit.post('metal', [0.26, 0.24, 0.16], [0, 0.18, 0], { sides: 8, shade: 0.8 });
  kit.post('hull', [0.52, 0.56, 0.44], [0, 0.92, 0], { sides: 8 });
  kit.group({ turn: FRONT }, () => {
    kit.box('hull', [0.52, 0.42, 0.3], [0, 0.96, 0.42], { round: 0.08 });
    for (const x of [-0.13, 0.13]) kit.box('gold', [0.15, 0.15, 0.03], [x, 1.14, 0.57]);
    kit.box('gold', [0.24, 0.24, 0.03], [0, 0.94, 0.57]);
  });
  kit.post('hull', [0.2, 0.14], [0, 1.48, 0], { sides: 8 });
  dish(kit, 0.24, { at: [0.3, 1.62, -0.1], turn: 0.9 });
  kit.bar('metal', [-0.24, 1.46, 0.1], [-0.3, 2, 0.12], 0.035);
}

/** A small car that looks to +z. */
function rover(kit) {
  for (const x of [-0.38, 0.38]) for (const z of [-0.42, 0.02, 0.46]) kit.post('boot', [0.17, 0.12], [x - 0.06, 0.17, z], { lean: -TURN, sides: 9 });
  kit.box('hull', [0.56, 0.16, 1.1], [0, 0.26, 0], { round: 0.05 });
  kit.box('gold', [0.42, 0.14, 0.36], [0, 0.42, -0.3]);
  solar(kit, 2, [0.24, 0.42], [0, 0.6, -0.28], { tilt: 0.1 });
  kit.bar('metal', [0.12, 0.4, 0.38], [0.12, 0.84, 0.4], 0.05);
  kit.box('hull', [0.28, 0.14, 0.16], [0.12, 0.82, 0.42], { round: 0.03 });
  for (const x of [0.05, 0.19]) kit.ball('light', 0.05, [x, 0.89, 0.51], { detail: 0, lit: true });
}

/** A relay mast, or a panel in the sun. Most of the moon has neither. */
const machines = [
  kit => {
    lattice(kit, 'metal', [0, 0, 0], 0.24, 3, 0.62);
    kit.post('stone', [0.32, 0.08], [0, 0, 0], { sides: 6 });
    dish(kit, 0.3, { at: [0.06, 1.25, 0.14], turn: kit.random(0.2, 1.3), tilt: 1.1 });
    kit.ball('light', 0.075, [0, 1.95, 0], { detail: 0, glow: 0.9, blink: 0.25 });
  },
  kit => {
    kit.post('metal', [0.07, 0.62], [0, 0, 0]);
    solar(kit, 2, [0.42, 0.72], [0, 0.66, 0], { turn: -0.7, tilt: 0.55 });
  },
];

const small = [
  kit => {
    boulder(kit, [0, 0, 0], kit.random(0.42, 0.62));
    boulder(kit, [0.52, 0, 0.2], 0.26, 1.08);
    boulder(kit, [-0.28, 0, 0.44], 0.17, 0.94);
  },
  kit => {
    crater(kit, [0, 0, 0], kit.random(0.45, 0.7));
    boulder(kit, [0.6, 0, -0.34], 0.2);
  },
  kit => {
    crater(kit, [-0.14, 0, -0.1], 0.42);
    crater(kit, [0.42, 0.001, 0.3], 0.24);
  },
  kit => {
    boulder(kit, [0, 0, 0], 0.34, 1.06);
    boulder(kit, [0.34, 0, 0.3], 0.2);
    boulder(kit, [-0.4, 0, 0.16], 0.13, 1.1);
  },
  kit => (kit.chance(0.5) ? kit.group({ scale: kit.random(0.9, 1.25) }, ice) : crater(kit, [0, 0, 0], kit.random(0.3, 0.5))),
  kit => (kit.chance(0.5) ? kit.pick(machines)(kit) : boulder(kit, [0, 0, 0], kit.random(0.2, 0.4))),
];

const large = [
  // A crater with a peak in it.
  kit => {
    crater(kit, [0, 0, 0], 1.62);
    kit.cone('rim', [0.52, 0.6], [0.05, 0.06, -0.05], { sides: 7 });
    kit.cone('rock', [0.3, 0.36], [0.46, 0.06, 0.2], { sides: 6 });
    circle(8, (angle, i) => i % 3 && boulder(kit, spot(angle + kit.random(-0.2, 0.2), 1.95), kit.random(0.14, 0.32)));
  },
  // The first ones who landed here.
  kit => {
    kit.post('rim', [1.5, 0.03], [0, 0, 0], { sides: 15 });
    kit.group({ turn: kit.random(-0.3, 0.3) }, lander);
    for (let i = 0; i < 9; i++) kit.box('track', [0.09, 0.012, 0.17], [1 + i * 0.13 + (i % 2) * 0.12, 0.03, 1.1 + i * 0.05 - (i % 2) * 0.1], { turn: 1.1 });
    boulder(kit, [-1.5, 0, 0.8], 0.3);
  },
  // An ear on the sky.
  kit => {
    kit.post('stone', [0.95, 0.12], [0, 0, 0], { sides: 10 });
    circle(4, angle => kit.bar('hull', spot(angle, 0.75, 0.1), spot(angle, 0.2, 1.15), 0.11), FRONT);
    kit.post('hull', [0.3, 0.22], [0, 1.08, 0], { sides: 10 });
    kit.moving({ at: [0, 1.32, 0], turn: 0.5 }, head => dish(head, 1.3, { at: [0, 0, 0], tilt: 0.62 }), (head, t) => {
      head.rotation.y = Math.sin(t * 0.07) * 0.9;
    });
    boulder(kit, [1.4, 0, 0.8], 0.26);
  },
  // A rover on its rounds.
  kit => {
    for (const far of [1.02, 1.62]) kit.ring('track', [far, 0.1], [0, -0.02, 0], { sides: 26 });
    boulder(kit, [0.1, 0, -0.1], 0.56);
    boulder(kit, [-0.38, 0, 0.34], 0.24);
    kit.moving({ at: [0, 0, 0] }, rover, (car, t) => {
      const angle = t * 0.16;
      car.position.set(Math.sin(angle) * 1.32, 0, Math.cos(angle) * 1.32);
      car.rotation.y = angle + TURN;
    });
  },
  // Power for the base.
  kit => {
    for (const x of [-0.95, 0.35]) {
      for (const z of [-0.9, 0.1, 1.1]) {
        kit.post('metal', [0.06, 0.42], [x, 0, z]);
        solar(kit, 3, [0.36, 0.7], [x, 0.44, z], { tilt: 0.5 });
      }
    }
  },
  // It was here before anyone. Most craters like this one are empty, so that finding it means something.
  kit => {
    crater(kit, [0, 0, 0], 1.35);
    if (kit.chance(0.75)) {
      boulder(kit, [0.3, 0, -0.2], 0.42);
      boulder(kit, [1.5, 0, 0.7], 0.24);
      return;
    }
    kit.box('monolith', [1.02, 2.3, 0.26], [0, 0.05, 0], { turn: FRONT });
    circle(5, angle => {
      kit.post('metal', [0.05, 0.3], spot(angle, 1.05, 0.06));
      kit.ball('light', 0.07, spot(angle, 1.05, 0.4), { detail: 0, lit: true });
    }, 0.4);
    kit.light('light', 2.6, [0.4, 0.6, 0.4], { strength: 0.5, day: 0 });
  },
];

// ── How the base builds ──────────────────────────────────────────────────────────────────────────

/** A round window in its frame. */
function porthole(kit, at, size, turn, busy) {
  kit.group({ at, turn }, () => {
    kit.post('metal', [size + 0.055, 0.05], [0, 0, 0], { tilt: TURN, sides: 10 });
    kit.post('glass', [size, 0.05], [0, 0, 0.025], { tilt: TURN, sides: 10, lit: busy });
  });
}

/** A way in that keeps the air inside. It leaves from `at` and opens to the front. */
function airlock(kit, at, turn, busy) {
  kit.group({ at, turn }, () => {
    kit.box('hull', [0.8, 0.74, 0.62], [0, 0, 0.31], { round: 0.12 });
    kit.box('roof', [0.62, 0.05, 0.5], [0, 0.73, 0.3]);
    kit.box('metal', [0.58, 0.07, 0.25], [0, 0, 0.74]);
    kit.box('door', [0.44, 0.5, 0.05], [0, 0.04, 0.62]);
    kit.box('glass', [0.26, 0.12, 0.03], [0, 0.34, 0.655], { lit: busy });
    kit.box('stripe', [0.52, 0.065, 0.1], [0, 0.56, 0.6]);
  });
}

/** Glass on a rim. What grows inside is up to `inside`. */
function bubble(kit, at, size, tall, inside) {
  kit.group({ at }, () => {
    kit.post('hull', [size + 0.1, 0.26], [0, 0, 0], { sides: 16 });
    kit.post('roof', [size + 0.13, 0.08], [0, 0.1, 0], { sides: 16 });
    kit.post('garden', [size - 0.04, 0.03], [0, 0.26, 0], { sides: 16 });
    kit.group({ at: [0, 0.29, 0] }, inside);
    kit.dome('pane', [size, tall], [0, 0.26, 0], { sides: 12, detail: 3, smooth: true, clear: 0.75 });
    // Meet the six ribs at the same latitude as the glazing.
    const rib = (angle, up) => spot(angle, Math.cos(up) * size, 0.26 + Math.sin(up) * tall);
    circle(6, angle => {
      for (let i = 0; i < 3; i++) kit.bar('hull', rib(angle, (i / 3) * TURN), rib(angle, ((i + 1) / 3) * TURN), 0.065, { glow: 0.18 });
    }, TAU / 24);
    kit.ring('hull', [Math.cos(TURN / 3) * size, 0.07], [0, 0.26 + 0.5 * tall, 0], { sides: 12, turn: TAU / 24, glow: 0.18 });
    kit.post('metal', [size * 0.2, 0.1, size * 0.14], [0, 0.2 + tall, 0], { sides: 12 });
    kit.post('pane', [size * 0.11, 0.025], [0, 0.3 + tall, 0], { sides: 10, glow: 0.7 });
  });
}

function tree(kit, [x, z], size, color = 'leaf') {
  kit.post('trunk', [0.05 * size, 0.4 * size], [x, 0, z], { sides: 5 });
  kit.ball(color, [0.31 * size, 0.4 * size, 0.31 * size], [x, 0.6 * size, z], { detail: 0, glow: 0.32 });
}

// Keep each blueprint with the building it grows into. The film behind the
// lines is pale by day, dark by night.
const glass = 'film';

/** Glass on a rim, with its ribs. */
function dome(kit, at, size, tall = size) {
  const arc = Array.from({ length: 6 }, (_, i) => [Math.cos((i / 5) * TURN) * size, 0.26 + Math.sin((i / 5) * TURN) * tall]);
  kit.group({ at }, () => {
    blown(kit, [[size + 0.1, 0.05], [size + 0.1, 0.26], ...arc], [0, 1, 4], { sides: 16, glass });
    for (const turn of [-0.6, 0, 0.6]) draft(kit, arc.map(([out, y]) => spot(FRONT + turn, out, y)));
  });
}

const garden = {
  plan(kit) {
    dome(kit, [0, 0, 0], 1.5);
    dome(kit, [-1.28, 0, 1.42], 0.82);
    kit.group({ at: spot(FRONT, 1.42), turn: FRONT }, () => {
      crate(kit, [0.86, 0.8, 0.62], [0, 0.05, 0.31], { glass });
      patch(kit, [0.44, 0.56], [0, 0.1, 0.63]);
    });
  },
  build(kit, level, busy) {
    bubble(kit, [0, 0, 0], 1.5, 1.5, () => {
      kit.post('hull', [0.32, 0.66], [-0.28, 0, -0.28], { sides: 9 });
      kit.post('glass', [0.335, 0.16], [-0.28, 0.32, -0.28], { sides: 9, lit: busy });
      kit.dome('roof', [0.32, 0.2], [-0.28, 0.66, -0.28], { sides: 9 });
      for (const [x, z, size, color] of [[0.55, 0.5, 1.15, 'leaf.0'], [-0.05, 0.85, 0.85, 'leaf.1'], [0.92, -0.05, 0.85, 'leaf.2'], [0.42, -0.72, 1.2, 'leaf.1'], [-0.85, 0.42, 1, 'leaf.2']]) tree(kit, [x, z], size, color);
    });
    airlock(kit, spot(FRONT, 1.42), FRONT, busy);
    if (level >= 2) {
      // Where they sleep.
      kit.post('hull', [0.52, 1.9], [0.2, 0.62, -1.62], { lean: -TURN, sides: 12 });
      for (const x of [0.62, 1.42]) kit.post('roof', [0.545, 0.12], [x, 0.62, -1.62], { lean: -TURN, sides: 12 });
      porthole(kit, [2.1, 0.66, -1.62], 0.26, TURN, busy);
      for (const x of [0.8, 1.75]) kit.box('metal', [0.12, 0.3, 0.8], [x, 0, -1.62]);
    }
    if (level >= 3) {
      bubble(kit, [-1.28, 0, 1.42], 0.82, 0.86, () => {
        for (const [x, z, size] of [[0, 0.1, 1], [0.38, -0.14, 0.7], [-0.32, -0.2, 0.75], [0.1, 0.48, 0.6]]) tree(kit, [x, z], size, 'flower');
      });
    }
    if (level >= 4) {
      // A room with a view.
      kit.spun('hull', [[0.5, 0], [0.34, 0.4], [0.28, 2.5], [0.62, 3]], [-1.3, 0, -1.2], { sides: 10 });
      kit.spun('glass', [[0.62, 0], [0.74, 0.42]], [-1.3, 3, -1.2], { sides: 10, lit: busy });
      kit.post('hull', [0.8, 0.1], [-1.3, 3.42, -1.2], { sides: 10 });
      kit.dome('roof', [0.62, 0.36], [-1.3, 3.52, -1.2], { sides: 10 });
    }
    if (level >= 5) {
      kit.post('hull', [0.46, 0.34], [0, 1.66, 0], { sides: 10 });
      kit.post('glass', [0.475, 0.16], [0, 1.74, 0], { sides: 10, lit: busy });
      kit.dome('roof', [0.46, 0.34], [0, 2, 0], { sides: 10 });
      kit.bar('metal', [0, 2.3, 0], [0, 3.1, 0], 0.06);
      kit.ball('light', 0.1, [0, 3.14, 0], { detail: 0, glow: 1, blink: 0.3 });
      kit.post('metal', [0.07, 0.4], [-1.3, 3.84, -1.2]);
      dish(kit, 0.52, { at: [-1.3, 4.2, -1.2], turn: FRONT });
    }
  },
};

// An orchard above the water tanks. The tallest tree reaches into the crown.
const orchard = {
  plan(kit) {
    blown(kit, [[1.3, 0.1], [0.9, 0.45], [0.9, 1.42]], [0, 2], { glass });
    dome(kit, [0, 1.42, 0], 1.22, 2.08);
    for (const side of [-1, 1]) draft(kit, [[0, 1.5, 0], [side * 1.65, 0.16, side * -1.65]]);
  },
  build(kit, level, busy) {
    const floor = 0.5 + (level - 1) * 0.46;
    kit.post('hull', [1.34, 0.5, 0.9], [0, 0, 0], { sides: 12 });
    for (let i = 1; i < level; i++) {
      const y = i * 0.46;
      kit.post('roof', [0.92, 0.52], [0, y, 0], { sides: 12 });
      kit.post('glass', [0.94, 0.22], [0, y + 0.12, 0], { sides: 12, lit: busy });
    }
    bubble(kit, [0, floor, 0], 1.22, 2.08, () => {
      tree(kit, [-0.16, -0.2], 1.92, 'leaf.1');
      circle(5, (a, i) => tree(kit, [0.74 * Math.cos(a), 0.74 * Math.sin(a)], 0.9 + i * 0.11, i % 2 ? 'leaf.2' : 'flower'));
    });
    airlock(kit, spot(FRONT, 1.01), FRONT, busy);
    for (const side of [-1, 1]) {
      const x = side * 1.34;
      kit.bar('hull', [x, 0.14, -x], [x * 0.5, floor, -x * 0.5], 0.17);
      kit.post('roof', [0.48, 0.26], [x, 0, -x], { sides: 8 });
      if (level >= 3) solar(kit, 2, [0.52, 1.08], [x, 0.48, -x], { turn: FRONT, tilt: 0.52 });
    }
  },
};

// Two low growing houses and a laboratory joined by pressure tubes.
const nursery = {
  plan(kit) {
    for (const side of [-1, 1]) dome(kit, [side, 0, -side], 0.91);
    kit.group({ at: [0, 0, -0.1] }, () => blown(kit, [[0.51, 0.1], [0.51, 2.15], [0, 2.5]], [1], { glass }));
  },
  build(kit, level, busy) {
    kit.group({ turn: FRONT }, () => {
      kit.post('hull', [0.58, 1.15], [0, 0, 0], { sides: 10 });
      kit.post('glass', [0.6, 0.28], [0, 0.64, 0], { sides: 10, lit: busy });
      airlock(kit, [0, 0, 0.5], 0, busy);
      for (const side of [-1, 1]) {
        const x = side * 1.51;
        kit.bar('metal', [0, 0.42, 0], [x, 0.42, 0], 0.48, { sides: 8 });
        bubble(kit, [x, 0, 0], 0.91, 0.96, () => {
          for (const u of [-0.4, 0, 0.4]) tree(kit, [u, 0], 0.88 - Math.abs(u) * 0.45, side < 0 ? 'flower' : 'leaf.1');
        });
      }
      if (level >= 2) {
        kit.bar('metal', [0, 0.46, 0], [0, 0.46, -1.34], 0.52, { sides: 8 });
        bubble(kit, [0, 0, -1.34], 0.86, 1.3, () => tree(kit, [0, 0], 1.2));
      }
      if (level >= 3) {
        kit.post('hull', [0.43, 1], [0, 1.15, 0], { sides: 10 });
        kit.post('glass', [0.45, 0.26], [0, 1.68, 0], { sides: 10, lit: busy });
      }
      kit.dome('roof', [0.56, 0.32], [0, level >= 3 ? 2.15 : 1.15, 0]);
      if (level >= 4) {
        kit.bar('metal', [0, 2.4, 0], [0, 3.02, 0], 0.12);
        solar(kit, 4, [0.56, 0.82], [0, 2.95, 0], { tilt: 0.48 });
      }
      if (level >= 5) for (const x of [-1.25, 1.25]) dish(kit, 0.58, { at: [x, 2.98, 0], turn: x });
    });
  },
};

const rocket = {
  plan(kit) {
    draft(kit, loop(2, 0.1, 8));
    kit.group({ at: [0.32, 0, 0.32] }, () => {
      blown(kit, [[0.38, 0.3], [0.62, 0.62], [0.62, 1.7], [0.62, 2.75], [0.5, 2.95], [0.5, 3.75], [0.38, 4.35], [0.2, 4.9], [0, 5.4]], [1, 2, 3, 5], { sides: 14, glass });
      circle(4, turn => kit.group({ turn }, () => draft(kit, [[0.62, 1.75, 0], [1.2, 0.95, 0], [1.2, 0.15, 0], [0.62, 0.62, 0]])));
      kit.group({ turn: FRONT }, () => {
        for (const y of [2.2, 3.35]) dot(kit, 0.17, [0, y, y > 3 ? 0.5 : 0.62]);
      });
    });
    // The tower that it leans on.
    const floors = [0.1, 1.05, 2, 2.95, 3.9];
    draft(kit, ...[-1.5, -0.95].map(x => [[x, 0.1, 0.3], [x, 3.9, 0.3]]), floors.map((y, i) => [i % 2 ? -0.95 : -1.5, y, 0.3]), ...floors.slice(2).map(y => [[-1.5, y, 0.3], [-0.2, y, 0.3]]));
  },
  build(kit, level, busy) {
    kit.post('stone', [2, 0.2], [0, 0, 0], { sides: 8 });
    kit.post('path', [1.72, 0.03], [0, 0.2, 0], { sides: 8 });
    kit.group({ at: [0.32, 0.23, 0.32] }, () => {
      kit.post('crater', [0.8, 0.02], [0, 0, 0], { sides: 14 });
      circle(4, angle => kit.bar('metal', spot(angle, 0.98), spot(angle, 0.56, 0.52), 0.12), FRONT);
      kit.ring('metal', [0.62, 0.15], [0, 0.52, 0], { sides: 14 });
      circle(3, angle => kit.post('boot', [0.22, 0.34, 0.12], spot(angle, 0.27, 0.17), { sides: 9 }), 0.5);
      kit.post('hull', [0.57, 1.05], [0, 0.5, 0], { sides: 16 });
      // Roll markings between the fins, like the black bars on a Saturn booster.
      circle(4, turn => kit.group({ turn }, () => {
        kit.wedge('roof', [0.12, 1.06, 0.56], [0, 0.5, 0.8]);
        kit.box('stripe', [0.13, 0.1, 0.54], [0, 0.5, 0.8]);
        kit.box('boot', [0.22, 0.61, 0.04], spot(FRONT, 0.55, 0.58), { turn: FRONT });
      }));
      kit.post('stripe', [0.59, 0.13], [0, 1.3, 0], { sides: 16, glow: 0.18 });
      if (level >= 2) {
        kit.post('hull', [0.57, 1], [0, 1.55, 0], { sides: 16 });
        kit.post('boot', [0.58, 0.08], [0, 1.72, 0], { sides: 16 });
        kit.post('boot', [0.58, 0.08], [0, 2.32, 0], { sides: 16 });
        porthole(kit, spot(FRONT, 0.55, 2.06), 0.135, FRONT, busy);
      }
      if (level >= 3) {
        kit.post('boot', [0.57, 0.22, 0.48], [0, 2.55, 0], { sides: 14 });
        kit.post('hull', [0.48, 0.85], [0, 2.77, 0], { sides: 14 });
        kit.post('stripe', [0.495, 0.1], [0, 3.3, 0], { sides: 14, glow: 0.18 });
      }
      if (level >= 4) {
        kit.post('hull', [0.48, 0.5, 0.45], [0, 3.62, 0], { sides: 14 });
        for (const turn of [0, FRONT, TURN]) porthole(kit, [Math.sin(turn) * 0.45, 3.86, Math.cos(turn) * 0.45], 0.1, turn, busy);
        kit.spun('roof', [[0.45, 0], [0.4, 0.34], [0.26, 0.72], [0.09, 1], [0.03, 1.36]], [0, 4.12, 0], { sides: 14 });
      } else {
        // Nobody wants moon dust in a stage that is still open.
        const top = [0, 1.55, 2.55, 3.62][level];
        kit.post('metal', [level < 3 ? 0.54 : 0.45, 0.06], [0, top, 0], { sides: 14 });
        kit.dome('cloth', [level < 3 ? 0.5 : 0.42, 0.2], [0, top + 0.05, 0], { sides: 9 });
      }
      if (level >= 5) {
        for (const side of [-1, 1]) {
          kit.group({ at: [side * 0.62, 0.3, side * -0.62] }, () => {
            kit.post('boot', [0.2, 0.2, 0.13], [0, 0, 0], { sides: 9 });
            kit.post('hull', [0.27, 2.2], [0, 0.18, 0], { sides: 11 });
            kit.post('stripe', [0.285, 0.12], [0, 1.9, 0], { sides: 11 });
            kit.cone('roof', [0.27, 0.62], [0, 2.38, 0], { sides: 11 });
          });
        }
      }
      if (busy) kit.smoke('smoke', [0.5, 0.05, 0.75], { size: 0.24, height: 0.9, count: 5, speed: 0.13 });
    });
    // The gantry grows along with it.
    lattice(kit, 'gantry', [-1.22, 0.23, 0.3], 0.62, level + 1);
    for (let i = 0; i < Math.min(level, 4); i++) kit.box('gantry', [0.76, 0.1, 0.26], [-0.6, 1.4 + i * 0.95, 0.3], { shade: 1.1 });
    kit.box('hull', [0.78, 0.12, 0.78], [-1.22, 0.23 + (level + 1) * 0.9, 0.3]);
    kit.ball('light', 0.11, [-1.22, 0.42 + (level + 1) * 0.9, 0.3], { detail: 0, glow: 1, blink: 0.3 });
  },
};

// A delta-wing shuttle on an inclined launch rail. The plan and both skins
// of the wing share the same swept outline.
const rail = { at: [0.55, 0.54, 0.55], turn: FRONT - 0.49, tilt: -0.57 };
const wing = [[0.32, 0.4], [2.03, 0.14], [2.03, 0.65], [0.32, 2.65]];
const shuttle = {
  plan(kit) {
    kit.group(rail, () => {
      blown(kit, [[0.52, 0.12], [0.52, 2.8], [0.4, 3.45], [0, 4.24]], [0, 1], { glass });
      for (const side of [-1, 1]) draft(kit, wing.map(([x, y]) => [x * side, y, 0]));
      patch(kit, [0.58, 0.22], [0, 3, 0.46]);
    });
  },
  build(kit, level, busy) {
    kit.post('metal', [1.55, 0.18], [0, 0, 0], { sides: 8 });
    kit.bar('gantry', [0, 0.16, -0.7], [0, 1.8, -0.7], 0.45);
    kit.group(rail, () => {
      kit.box('boot', [0.76, 3.7, 0.25], [0, -0.14, -0.61]);
      kit.spun('hull', [[0.58, 0.24], [0.5, 1.46], [0.5, 2.85], [0.42, 3.4], [0.2, 3.93]], [0, 0, 0], { sides: 12 });
      kit.post('boot', [0.21, 0.31, 0.065], [0, 3.92, 0], { sides: 12 });
      kit.post('roof', [0.51, 0.16], [0, 2.45, 0], { sides: 12 });
      kit.ball('boot', [0.4, 0.3, 0.2], [0, 3.04, 0.38]);
      kit.box('pane', [0.57, 0.14, 0.1], [0, 3.01, 0.51], { lit: busy, round: 0.04 });
      for (const side of [-1, 1]) {
        kit.slab('boot', wing.map(([x, y]) => [side * x, -y]), 0.14, [0, 0, -0.07], { tilt: TURN });
        kit.slab('hull', wing.map(([x, y]) => [side * x * 0.96, -y * 0.89]), 0.09, [0, 0.1, 0.05], { tilt: TURN });
        kit.box('stripe', [0.18, 0.5, 0.24], [side * 1.9, 0.2, 0.01]);
        kit.post('boot', [0.24, 0.36, 0.16], [side * 0.26, -0.05, 0], { sides: 8 });
        if (level >= 3) {
          kit.post('roof', [0.21, 1.44], [side * 0.69, 0.1, 0.15], { sides: 8 });
          kit.cone('hull', [0.21, 0.64], [side * 0.69, 1.54, 0.15], { sides: 8 });
        }
      }
      if (level >= 2) kit.slab('roof', [[-0.3, 0.44], [-0.1, 1.35], [-0.43, 1.35], [-1.55, 0.44]], 0.12, [-0.06, 0, 0], { lean: -TURN });
      if (level >= 4) star(kit, [0, 1.92, 0.51], 0.36);
      if (busy) kit.smoke('smoke', [0.36, 0, 0.4], { size: 0.22, height: 0.8, count: 4, speed: 0.13 });
    });
    if (level >= 5) {
      lattice(kit, 'gantry', [-1.42, 0, 0.24], 0.48, 4);
      kit.bar('hull', [-1.42, 3.52, 0.24], [0.06, 3.52, -0.82], 0.19);
    }
  },
};

// Two sounding rockets share one service tower.
const twins = {
  plan(kit) {
    for (const x of [-0.74, 0.74]) kit.group({ at: [x, 0, -x] }, () => {
      blown(kit, [[0.42, 0.14], [0.42, 2.38], [0.34, 2.96], [0, 3.81]], [0, 1, 2], { glass });
      for (const side of [-1, 1]) draft(kit, [[side * 0.28, 1.16, -side * 0.28], [side * 0.6, 0.21, -side * 0.6], [0, 0.21, 0]]);
    });
  },
  build(kit, level, busy) {
    const height = 1.18 + level * 0.49;
    kit.group({ turn: FRONT }, () => {
      kit.box('boot', [3.82, 0.18, 1.84], [0, 0, 0]);
      lattice(kit, 'metal', [0, 0.18, -0.42], 0.52, level + 1, 0.56);
      kit.box('gantry', [2.24, 0.15, 0.45], [0, height - 0.58, -0.3]);
      for (const x of [-1.05, 1.05]) {
        kit.post('roof', [0.79, 0.18], [x, 0.18, 0], { sides: 8 });
        kit.post('boot', [0.34, 0.32, 0.21], [x, 0.36, 0], { sides: 8 });
        kit.post('hull', [0.44, height - 0.5, 0.38], [x, 0.54, 0], { sides: 12 });
        kit.post('stripe', [0.41, 0.19], [x, height - 0.25, 0], { sides: 12 });
        kit.spun('roof', [[0.38, 0], [0.31, 0.54], [0, 1.18]], [x, height, 0], { sides: 12 });
        for (const side of [-1, 1]) kit.slab('roof', [[0, 0.1], [side * 0.75, 0.1], [side * 0.38, 1.1], [0, 1.1]], 0.12, [x, 0.24, 0.06], { tilt: -TURN });
        if (level >= 2) porthole(kit, [x, height - 0.62, 0.38], 0.14, 0, busy);
        if (level >= 4) kit.post('boot', [0.44, 0.25], [x, 1.26, 0], { sides: 12 });
      }
      if (busy) kit.smoke('smoke', [-0.8, 0.36, 0.47], { size: 0.24, height: 0.86, count: 5, speed: 0.13 });
    });
  },
};

// A station with a wheel to live in.
const station = {
  build(kit, level, busy) {
    kit.post('stone', [1.35, 0.14], [0, 0, 0], { sides: 12 });
    kit.spun('hull', [[0.95, 0], [0.74, 0.34], [0.74, 1.72]], [0, 0.14, 0], { sides: 12 });
    kit.post('glass', [0.755, 0.24], [0, 0.72, 0], { sides: 12, lit: busy });
    kit.dome('roof', [0.74, 0.42], [0, 1.86, 0], { sides: 12 });
    airlock(kit, spot(FRONT, 0.7), FRONT, busy);
    if (level >= 2) {
      kit.ring('hull', [1.72, 0.5], [0, 1.5, 0], { sides: 22 });
      kit.ring('roof', [1.72, 0.24], [0, 1.68, 0], { sides: 22 });
      circle(5, angle => {
        kit.bar('metal', spot(angle, 0.7, 1.5), spot(angle, 1.55, 1.5), 0.17);
        kit.bar('metal', spot(angle + 0.3, 1.72, 1.35), spot(angle + 0.3, 1.86), 0.09);
      }, 0.2);
      for (let i = -5; i <= 5; i++) {
        const angle = FRONT + i * TAU / 22;
        kit.box('glass', [0.29, 0.13, 0.065], spot(angle, 1.94, 1.46), { turn: TURN - angle, lit: busy });
      }
    }
    if (level >= 3) {
      kit.post('metal', [0.1, 0.7], [0, 2.22, 0], { sides: 7 });
      kit.group({ at: [0, 2.72, 0], turn: FRONT }, () => {
        kit.bar('metal', [-2.2, 0, 0], [2.2, 0, 0], 0.09);
        for (const side of [-1, 1]) solar(kit, 3, [0.5, 0.86], [side * 1.42, 0, 0], { tilt: 0.62 });
      });
    }
    if (level >= 4) {
      kit.post('hull', [0.54, 1.05], [0, 2.85, 0], { sides: 12 });
      kit.post('glass', [0.555, 0.22], [0, 3.3, 0], { sides: 12, lit: busy });
      kit.ring('hull', [0.92, 0.26], [0, 3.05, 0], { sides: 18 });
      kit.dome('roof', [0.54, 0.3], [0, 3.9, 0], { sides: 12 });
    }
    if (level >= 5) {
      kit.post('metal', [0.08, 0.5], [0, 4.14, 0]);
      dish(kit, 0.82, { at: [0, 4.56, 0], turn: FRONT, tilt: 0.65 });
      for (const angle of [0, 1.57]) kit.ball('light', 0.1, spot(angle, 1.72, 1.86), { detail: 0, glow: 1, blink: 0.3 });
    }
  },
  plan(kit) {
    blown(kit, [[0.98, 0.05], [0.76, 0.42], [0.76, 1.95], [0.5, 2.26], [0, 2.36]], [0, 2], { sides: 14, glass });
    // The wheel.
    kit.ring(glass, [1.72, 0.44], [0, 1.4, 0], { sides: 22, clear: 0.5 });
    draft(kit, loop(1.98, 1.4, 26), loop(1.46, 1.4, 22));
    circle(5, angle => draft(kit, [spot(angle, 0.76, 1.4), spot(angle, 1.46, 1.4)]), 0.2);
    // The wings.
    draft(kit, [[0, 2.36, 0], [0, 3, 0]]);
    kit.group({ at: [0, 3, 0], turn: FRONT }, () => {
      draft(kit, [[-0.7, 0, 0], [0.7, 0, 0]]);
      for (const side of [-1, 1]) {
        kit.group({ at: [side * 1.5, 0, 0], tilt: 0.75 }, () => {
          kit.box(glass, [1.6, 0.03, 0.96], [0, 0, 0], { clear: 0.5 });
          draft(kit, [[-0.8, 0, -0.48], [0.8, 0, -0.48], [0.8, 0, 0.48], [-0.8, 0, 0.48], [-0.8, 0, -0.48]], ...[-0.27, 0.27].map(x => [[x, 0, -0.48], [x, 0, 0.48]]));
        });
      }
    });
    kit.group({ at: spot(FRONT, 0.76), turn: FRONT }, () => patch(kit, [0.44, 0.66], [0, 0.1, 0.1]));
  },
};

// A centrifuge tipped towards the sky. The cabins go on in opposite pairs.
const axle = { at: [0, 2.08, 0], turn: FRONT, tilt: 1.19 };
const centrifuge = {
  plan(kit) {
    kit.group(axle, () => {
      kit.ring(glass, [1.75, 0.36], [0, 0, 0], { sides: 20, clear: 0.5 });
      draft(kit, loop(1.94, 0, 20), loop(1.56, 0, 20), loop(0.42, 0, 10));
      circle(6, a => draft(kit, [spot(a, 0.42), spot(a, 1.56)]));
    });
    for (const x of [-1, 1]) draft(kit, [[x, 0.08, -x], [0, 2.08, 0]]);
  },
  build(kit, level, busy) {
    for (const x of [-1, 1]) {
      kit.post('roof', [0.62, 0.26], [x, 0, -x], { sides: 8 });
      kit.bar('metal', [x, 0.25, -x], [0, 2.08, 0], 0.28);
      if (level >= 4) solar(kit, 2, [0.54, 1.14], [x, 0.5, -x], { turn: FRONT, tilt: 0.44 });
    }
    kit.group(axle, () => {
      kit.post('roof', [0.48, 1.18], [0, -0.5, 0], { sides: 12 });
      kit.post('hull', [0.37, 0.12], [0, 0.68, 0], { sides: 12 });
      kit.post('glass', [0.25, 0.06], [0, 0.8, 0], { sides: 10, lit: busy });
      kit.ring('hull', [1.75, 0.34], [0, 0, 0], { sides: 24 });
      if (level >= 3) kit.ring('roof', [1.51, 0.14], [0, 0, 0], { sides: 24 });
      circle(6, (a, i) => {
        kit.bar('hull', spot(a, 0.32), spot(a, 1.7), 0.12);
        if (i % 3 >= level) return;
        kit.post('roof', [0.34, 0.58], spot(a, 1.75, -0.26), { sides: 8 });
        kit.post('glass', [0.24, 0.08], spot(a, 1.75, 0.32), { sides: 8, lit: busy });
      });
      if (level >= 5) kit.ring('gold', [2.03, 0.1], [0, 0, 0], { sides: 24 });
    });
  },
};

// Aim away from the review tower and the crane, both on the right.
const barrel = { at: [0, 2.12, 0], turn: FRONT - 1.12, tilt: 0.9 };
const observatory = {
  plan(kit) {
    blown(kit, [[1.52, 0.1], [1.1, 0.48], [1.1, 1.26]], [0, 2], { glass });
    kit.group(barrel, () => blown(kit, [[0.52, -1.14], [0.58, 0.44], [0.74, 0.65], [0.74, 2.06]], [0, 2, 3], { glass }));
  },
  build(kit, level, busy) {
    kit.post('hull', [1.52, 0.44, 1.16], [0, 0, 0], { sides: 12 });
    kit.post('glass', [1.16, 0.46], [0, 0.44, 0], { sides: 12, lit: busy });
    kit.post('roof', [1.28, 0.38, 1.06], [0, 0.9, 0], { sides: 12 });
    airlock(kit, spot(FRONT, 1.12), FRONT, busy);
    kit.group({ turn: barrel.turn }, () => {
      for (const x of [-0.72, 0.72]) {
        kit.box('hull', [0.26, 0.98, 0.6], [x, 1.24, 0]);
        kit.post('gold', [0.35, 0.48], [x - 0.24, 2.12, 0], { lean: -TURN, sides: 10 });
      }
    });
    kit.group(barrel, () => {
      const end = 0.96 + level * 0.36;
      kit.post('hull', [0.56, 1.72], [0, -1.14, 0], { sides: 14 });
      kit.post('roof', [0.6, 0.19], [0, -1.28, 0], { sides: 14 });
      kit.post('hull', [0.72, end - 0.52], [0, 0.52, 0], { sides: 14 });
      kit.post('roof', [0.76, 0.24], [0, end - 0.2, 0], { sides: 14 });
      kit.post('boot', [0.62, 0.05], [0, end, 0], { sides: 14 });
      kit.dome('planet', [0.47, 0.1], [0, end + 0.05, 0], { sides: 12, glow: 0.24 });
      kit.ball('lamp', 0.086, [0.17, end + 0.12, -0.16], { detail: 0, glow: 0.8 });
      if (level >= 3) {
        kit.post('metal', [0.15, 1.42], [0, -0.47, -0.79], { sides: 8 });
        kit.post('roof', [0.19, 0.24], [0, 0.91, -0.79], { sides: 8 });
      }
    });
    if (level >= 4) for (const x of [-1, 1]) {
      kit.post('metal', [0.11, 0.74], [1.4 * x, 0, -1.4 * x]);
      dish(kit, level === 5 ? 0.66 : 0.45, { at: [1.4 * x, 0.74, -1.4 * x], turn: barrel.turn });
    }
  },
};

/** How high the crane has to reach at each level. */
const builtTo = [2, 2.7, 3.5, 4.4, 4.9];

function drawHall(kit, { level, busy, state }, design) {
  if (state === 'planning') return solid(kit, design.plan);
  kit.shade([5.4, 5.2], [0.2, 0.06, 0.2], 0.42);
  design.build(kit, level, busy);
  if (!busy) return;
  // By night the lamps of the base have nearly the cyan of a review, so all other work is lit in blue.
  const lamp = state === 'reviewing' ? 'light' : 'working';
  kit.light(lamp, 4.6, [0.6, 1, 2.6], { strength: 0.6, day: 0 });
  kit.light(lamp, 4.2, [2.7, 1, 0], { strength: 0.52, day: 0 });
}

// ── Who lives here ───────────────────────────────────────────────────────────────────────────────

// A single surface from Gary's chin to his crown. Each ring is [height,
// radius, forward offset]: the jaw narrows and comes forward below his smile.
const garyHead = (() => {
  const sides = 32;
  const profile = [
    [-1.19, 0, 0.35], [-1.17, 0.19, 0.34], [-1.11, 0.35, 0.32], [-0.99, 0.51, 0.25],
    [-0.78, 0.77, 0.1], [-0.61, 0.92, 0], [-0.43, 1, 0], [-0.22, 1.045, 0], [0, 1.06, 0],
    [0.24, 1.05, 0], [0.46, 1, 0], [0.66, 0.91, 0], [0.84, 0.77, 0], [0.98, 0.6, 0],
    [1.09, 0.4, 0], [1.15, 0.21, 0], [1.17, 0, 0],
  ];
  const rings = profile.map(([y, radius, offset], i) => {
    // Take the slope across both neighbouring rings so the light rolls over the cheeks.
    const [low, base, from] = profile[i - 1] ?? profile[i];
    const [high, top, to] = profile[i + 1] ?? profile[i];
    return Array.from({ length: sides }, (_, j) => {
      const x = Math.sin(j * TAU / sides), z = Math.cos(j * TAU / sides);
      const slope = (base - top + z * (from - to)) / (high - low);
      return { position: [radius * x, y, radius * z + offset], normal: radius ? [x, slope, z] : [0, Math.sign(y), 0] };
    });
  });
  const corners = [];
  for (let i = 1; i < rings.length; i++) {
    const below = rings[i - 1], above = rings[i];
    for (let j = 0; j < sides; j++) {
      const next = (j + 1) % sides;
      if (i > 1) corners.push(below[j], below[next], above[j]);
      if (i < rings.length - 1) corners.push(above[j], below[next], above[next]);
    }
  }
  return surface(corners);
})();

/** The face on Orbit's mission patch, looking along +z. The pivot is between his ears. */
function gary(kit) {
  kit.group({ scale: [1, 1, 0.88] }, () => kit.mesh('skin.0', garyHead, [0, 0, 0], { glow: 0.16 }));
  kit.cone('brow', [0.21, 0.35], [0, -0.41, 0.95], { sides: 4, turn: FRONT });
  // The smile follows the curve of the chin and disappears behind the tusks.
  const smile = x => [x, -0.69 + x * x, 0.8 - 0.22 * x * x];
  for (let i = -4; i < 4; i++) kit.bar('monolith', smile(i / 10), smile((i + 1) / 10), 0.065);
  for (const side of [-1, 1]) {
    kit.ball('skin.0', [0.225, 0.32, 0.18], [side * 0.99, -0.1, 0], { smooth: true, shade: 0.85 });
    kit.cone('skin.0', [0.32, 0.79], [side * 0.86, -0.15, 0], { sides: 8, lean: side * -0.74 });
    kit.cone('skin.3', [0.15, 0.49], [side * 1.01, -0.08, 0.17], { sides: 6, lean: side * -0.58, tilt: -0.2, shade: 0.8 });
    kit.group({ at: [side * 0.44, -0.035, 0.83], turn: side * 0.36 }, () => {
      kit.ball('brow', [0.214, 0.21, 0.09], [0, 0, 0], { detail: 2, smooth: true });
      kit.ball('ivory', [0.19, 0.19, 0.11], [0, 0, 0.035], { detail: 2, smooth: true, glow: 0.25 });
      kit.ball('monolith', [0.11, 0.115, 0.05], [-side * 0.05, 0, 0.135], { detail: 2, smooth: true });
      kit.ball('ivory', 0.031, [-side * 0.05 - 0.03, 0.043, 0.18], { smooth: true, glow: 0.8 });
    });
    kit.box('brow', [0.76, 0.235, 0.22], [side * 0.46, 0.17, 0.82], { round: 0.045, turn: side * 0.45, lean: side * 0.24 + 0.05, shade: 0.74 });
    kit.spun('ivory', [[0.09, 0], [0.12, 0.04], [0.034, 0.36], [0, 0.4]], [side * 0.36, -0.71, 0.8], { sides: 9, lean: side * -0.32, tilt: 0.35, glow: 0.25 });
  }
}

/** One of the small ones who do the work, in a suit and with the visor up. They face +z. */
function astronaut(kit, { suit, face = 'skin', hair = false }) {
  for (const side of [-1, 1]) {
    kit.box('boot', [0.14, 0.12, 0.22], [side * 0.1, 0, 0.02]);
    kit.post(suit, [0.09, 0.2], [side * 0.1, 0.1, 0], { sides: 6 });
    kit.bar(suit, [side * 0.18, 0.55, 0], [side * 0.27, 0.32, 0.12], 0.11, { sides: 6 });
    if (face === 'skin') kit.cone('skin', [0.07, 0.27], [side * 0.19, 0.79, 0.03], { sides: 4, lean: side * -1.15 });
    if (hair) kit.bar('hair', [side * 0.15, 0.7, 0.16], [side * 0.19, 0.42, 0.17], 0.08);
  }
  kit.post(suit, [0.2, 0.35, 0.17], [0, 0.26, 0], { sides: 8 });
  kit.box(suit, [0.34, 0.36, 0.17], [0, 0.24, -0.23], { round: 0.04, shade: 0.86 });
  kit.box('hull', [0.22, 0.07, 0.03], [0, 0.42, -0.32]);
  kit.box('hull', [0.16, 0.11, 0.05], [0, 0.4, 0.16]);
  kit.ball('hull', 0.27, [0, 0.81, -0.05], { smooth: true });
  kit.ball(face, 0.2, [0, 0.8, 0.09], { smooth: true });
  if (face !== 'skin') return;
  kit.box(hair ? 'hair' : 'brow', [0.25, hair ? 0.09 : 0.045, 0.06], [0, hair ? 0.9 : 0.85, 0.24]);
  for (const side of [-1, 1]) kit.cone('ivory', [0.03, 0.09], [side * 0.07, 0.68, 0.24], { sides: 4 });
}

/** The star that the whole crew wears. It faces +z. */
function star(kit, at, size, glow = 0) {
  circle(5, lean => kit.group({ at, lean }, () => kit.slab('ivory', [[size * -0.3, 0], [size * 0.3, 0], [0, -size]], 0.02, [0, 0, 0], { tilt: TURN, glow })));
  kit.post('ivory', [size * 0.36, 0.02], at, { tilt: TURN, sides: 5, glow });
}

/** Everything that merged is a satellite now. They all face +z. */
const satellites = [
  // The first one of all.
  kit => {
    kit.ball('hull', 0.25, [0, 0, 0], { detail: 2 });
    kit.ring('stripe', [0.25, 0.05], [0, 0, 0], { sides: 14 });
    for (const [x, z] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) kit.bar('metal', [x * 0.13, 0.1, z * 0.13], [x * 0.36, 0.52, z * 0.3 - 0.2], 0.035);
  },
  // One with wings.
  kit => {
    kit.box('gold', [0.28, 0.3, 0.28], [0, -0.15, 0]);
    kit.bar('metal', [-0.4, 0, 0], [0.4, 0, 0], 0.05);
    for (const side of [-1, 1]) solar(kit, 2, [0.22, 0.4], [side * 0.42, 0, 0], { tilt: 0.7 });
    dish(kit, 0.17, { at: [0, 0.14, 0.05], tilt: 0.7 });
  },
  // One that left to look further than anyone.
  kit => {
    dish(kit, 0.4, { at: [0, -0.04, 0], tilt: 0.85 });
    kit.post('gold', [0.15, 0.16], [0, -0.2, -0.08], { sides: 8 });
    kit.bar('metal', [0.08, -0.12, -0.08], [0.56, -0.24, -0.1], 0.04);
    kit.bar('metal', [-0.08, -0.12, -0.08], [-0.5, 0.06, -0.2], 0.035);
    kit.box('hull', [0.12, 0.12, 0.12], [0.58, -0.3, -0.1]);
  },
  // An eye above the air.
  kit => kit.group({ tilt: 0.5, lean: 0.35 }, () => {
    kit.post('hull', [0.17, 0.62], [0, -0.32, 0], { sides: 10 });
    kit.post('roof', [0.18, 0.1], [0, -0.1, 0], { sides: 10 });
    kit.post('monolith', [0.135, 0.02], [0, 0.29, 0], { sides: 10 });
    kit.box('metal', [0.3, 0.03, 0.28], [0, 0.3, -0.2], { tilt: -0.7 });
    for (const side of [-1, 1]) kit.box('solar', [0.2, 0.44, 0.03], [side * 0.3, -0.26, 0]);
  }),
];

// Landing lights, seen from the cockpit. Keep the deck below the shadows of
// the crew and the four projectors that draw a plan over it.
const pads = [
  // A compass rose and the apron that leads to the crew quarters.
  kit => {
    kit.post('metal', [2.8, 0.04, 2.74], [0, 0, 0], { sides: 24 });
    kit.post('path', [2.05, 0.042, 1.99], [0, 0, 2.7], { sides: 18, shade: 0.91 });
    kit.post('mark', [2.55, 0.044, 2.53], [0, 0, 0], { sides: 24 });
    kit.post('path', [2.46, 0.048, 2.43], [0, 0, 0], { sides: 24 });
    circle(12, (angle, i) => {
      const turn = TURN - angle;
      kit.box('light', [i % 3 ? 0.14 : 0.54, 0.05, 0.1], spot(angle, 2.63, 0.045), { turn, lit: true });
      kit.box('mark', [i % 3 ? 0.07 : 0.18, 0.016, i % 3 ? 0.2 : 0.42], spot(angle, 2.24, 0.045), { turn });
    });
    for (let i = 0; i < 3; i++) for (const side of [-1, 1]) kit.box('mark', [0.52, 0.014, 0.12], [side * 0.22, 0.044, 3.5 + i * 0.38], { turn: side * -0.5 });
  },
  // A strip with piano keys at the threshold and a broken centre line.
  kit => {
    kit.box('soil', [4.1, 0.032, 7.3], [0, 0, 1.12]);
    kit.box('track', [3.5, 0.038, 7.3], [0, 0, 1.12]);
    for (const side of [-1, 1]) {
      kit.box('rim', [0.09, 0.04, 7.3], [side * 1.66, 0, 1.12]);
      for (let i = 0; i < 6; i++) kit.box('light', [0.16, 0.07, 0.34], [side * 1.9, 0, i * 1.32 - 2.18], { lit: true });
      for (let i = 0; i < 4; i++) kit.box('hull', [0.16, 0.042, 0.68], [side * (0.42 + 0.3 * i), 0, 4.18]);
    }
    for (let i = 0; i < 3; i++) kit.box('hull', [0.12, 0.042, 0.47], [0, 0, 2.24 + 0.87 * i]);
  },
  // A cluster of pressure pads with a short, striped gangway.
  kit => {
    for (const side of [-1, 1]) {
      kit.post('roof', [1.69, 0.024], [side * 1.35, 0, 0], { sides: 12 });
      kit.post('path', [1.5, 0.03], [side * 1.35, 0, 0], { sides: 12 });
      for (let i = -1; i <= 1; i++) kit.box('light', [0.14, 0.06, 0.47], [side * (2.93 - Math.abs(i) * 0.22), 0, i * 0.78], { turn: -side * i * 0.52, lit: true });
    }
    kit.box('metal', [1.76, 0.034, 3.3], [0, 0, 2.62]);
    for (let i = 0; i < 6; i++) kit.box('path', [1.5, 0.04, 0.33], [0, 0, 2.14 + 0.38 * i]);
    kit.post('rim', [2.1, 0.046], [0, 0, 0], { sides: 12 });
  },
  // A six-sided docking plate, with a clamp at every joint.
  kit => {
    kit.post('roof', [3.04, 0.036], [0, 0, 0]);
    kit.post('stone', [2.75, 0.044], [0, 0, 0]);
    circle(6, turn => kit.group({ turn }, () => {
      kit.box('boot', [1.28, 0.07, 0.46], [0, 0, 2.46]);
      kit.box('light', [0.92, 0.08, 0.14], [0, 0, 2.55], { lit: true });
      kit.box('hull', [0.22, 0.05, 0.46], [0, 0, 1.92]);
    }), TAU / 12);
    for (const x of [-0.62, 0.62]) kit.box('track', [0.24, 0.022, 2.2], [x, 0, 3.41]);
  },
];

const parts = {
  ground(kit, { wild }) {
    const land = kit.pick(['ground', 'ground', 'rock', 'rim', 'stone']);
    const depth = kit.pick([1, 1.4, 1.85]);
    kit.tile('soil', depth - 0.6, -depth, { grow: -0.38 });
    kit.tile('rock', 0.42, -0.66, { grow: -0.06 });
    kit.tile('rim', 0.26, -0.34, { grow: 0.14, round: 0.1 });
    kit.tile(land, 0.24, -0.24, { grow: 0.06, round: 0.16, shade: kit.random(0.88, 1.04) });
    // Keep the high ground behind the buildings, clear of the crew and signs.
    const angle = wild ? kit.random(0, TAU) : FRONT + kit.pick([-1, 1]) * kit.random(2.4, 2.8);
    kit.group({ at: spot(angle, 4.05), turn: TURN - angle }, () => {
      if (land === 'rock') {
        // A broken stack of hexagonal basalt columns.
        for (const [x, z, rise] of [[-0.96, 0, 0.5], [-0.32, 0.31, 1.4], [0.32, 0, 0.95], [0.96, 0.26, 0.44], [-0.34, -0.38, 0.62]]) {
          kit.post('soil', [0.44, rise * kit.random(0.74, 1.24), 0.36], [x, 0, z], { shade: kit.random(1.12, 1.45) });
        }
      } else if (land === 'rim') {
        kit.group({ scale: [1.72, 1, 0.66] }, () => kit.post('ice', [1, 0.018, 0.94], [0, 0, 0], { sides: 8 }));
        for (const x of [-0.98, -0.25, 0.24, 0.86]) kit.cone('ice', [0.36, kit.random(0.55, 1.56)], [x, 0, kit.random(-0.22, 0.22)], { sides: 5, lean: -x * 0.48, glow: 0.22 });
      } else if (land === 'stone') {
        crater(kit, [-0.53, 0, 0], 0.7);
        crater(kit, [0.6, 0, 0.16], 0.38);
      } else {
        boulder(kit, [0, 0, 0], kit.random(0.4, 0.88));
        for (const x of [-1.2, -0.61, 0.52, 0.95]) boulder(kit, [x, 0, kit.random(-0.42, 0.42)], kit.random(0.14, 0.42));
      }
    });
    circle(wild ? 3 : 2, a => crater(kit, spot(a, kit.random(wild ? 3.5 : 4.1, 4.25)), kit.random(0.18, 0.46)), angle + 1.15);
    for (let i = 0; i < 4; i++) boulder(kit, spot(kit.random(0, TAU), kit.random(wild ? 2.8 : 4, 4.6)), kit.random(0.06, 0.18));
    if (!wild) kit.group({ at: [-0.8, 0, -0.8], turn: FRONT + kit.random(-0.38, 0.38) }, kit.pick(pads));
  },

  // A corridor to walk through without a suit.
  bridge(kit, { length }) {
    const [from, long] = [-0.75, length + 1.5];
    kit.box('boot', [0.62, 0.07, long - 0.02], [0, 0.04, from + long / 2]);
    for (const x of [-0.32, 0.32]) kit.box('mark', [0.08, 0.06, long - 0.4], [x, 0.19, from + long / 2], { lit: 'pane' });
    for (let i = 1; i < 5; i++) kit.ring('hull', [0.44, 0.09], [0, 0.42, from + 0.15 + (i / 5) * (long - 0.3)], { tilt: TURN, sides: 10 });
    for (const z of [from, from + long - 0.3]) {
      kit.post('hull', [0.54, 0.3], [0, 0.42, z], { tilt: TURN, sides: 10 });
      kit.post('solar', [0.55, 0.12], [0, 0.42, z + 0.09], { tilt: TURN, sides: 10 });
      kit.post('door', [0.36, 0.34], [0, 0.42, z - 0.02], { tilt: TURN, sides: 10 });
    }
    kit.post('pane', [0.42, long - 0.3], [0, 0.42, from + 0.15], { tilt: TURN, sides: 10, clear: 0.66 });
  },

  wild(kit, { room }) {
    kit.pick(room > 1.6 ? large : small)(kit);
  },

  // Gary keeps watch, and a planet keeps him company.
  landmark(kit) {
    kit.post('stone', [2.56, 0.12], [0, 0, 0], { sides: 24 });
    circle(16, angle => kit.ball('light', 0.06, spot(angle, 2.44, 0.14), { detail: 0, lit: true }));
    kit.group({ at: [0, 0.1, 0], turn: FRONT }, () => {
      kit.spun('hull', [[2.1, 0], [2.26, 0.18], [2.14, 0.72], [1.72, 0.88]], [0, 0, 0], { sides: 24 });
      kit.spun('stripe', [[2.26, 0], [2.2, 0.24]], [0, 0.28, 0], { sides: 24, glow: 0.22 });
      kit.spun('boot', [[2.19, 0], [2.17, 0.08]], [0, 0.58, 0], { sides: 24 });
      for (let i = -3; i <= 3; i++) kit.box('light', [0.22, 0.07, 0.06], spot(TURN + i * 0.26, 2.17, 0.585), { turn: -i * 0.26, lit: true });
      // His badge.
      kit.group({ at: spot(1.05, 2.15, 0.42), turn: TURN - 1.05, tilt: -0.2 }, () => {
        kit.post('gold', [0.4, 0.1], [0, 0, 0], { tilt: TURN, sides: 18 });
        kit.post('solar', [0.32, 0.1], [0, 0, 0.03], { tilt: TURN, sides: 18 });
        star(kit, [0, 0, 0.13], 0.25);
      });
      kit.ring('metal', [1.56, 0.34], [0, 0.9, 0], { sides: 24 });
      kit.ring('hull', [1.56, 0.21], [0, 1.04, 0], { sides: 24 });
      kit.post('boot', [1.46, 0.04], [0, 0.9, 0], { sides: 24 });
      // Face the visor up towards the camera. Its dark lining keeps the solar
      // panels behind him from showing through the glass as he looks around.
      kit.group({ at: [0, 2.38, 0], tilt: -0.72 }, () => {
        kit.ball('boot', [1.77, 1.77, 0.4], [0, 0, -0.47], { detail: 2, smooth: true });
        kit.moving({ scale: 1.16, tilt: 0.02 }, gary, (head, t) => {
          head.rotation.y = Math.sin(t * 0.23) * 0.22;
          head.rotation.x = Math.sin(t * 0.61) * 0.04;
        });
        kit.ball('pane', 1.84, [0, 0, 0], { detail: 3, smooth: true, clear: 0.91 });
        // A light inside the pressure seal, with the two radio housings outside.
        kit.ring('hull', [1.82, 0.21], [0, 0, 0], { sides: 48, tilt: TURN, glow: 0.22 });
        kit.ring('metal', [1.74, 0.08], [0, 0, 0.28], { sides: 48, tilt: TURN, lit: 'pane' });
        for (const side of [-1, 1]) {
          kit.group({ at: [side * 1.84, -0.12, 0], lean: -side * TURN }, () => {
            kit.post('boot', [0.56, 0.19], [0, -0.08, 0], { sides: 16 });
            kit.post('hull', [0.47, 0.32, 0.36], [0, 0.1, 0], { sides: 16 });
            kit.post('stripe', [0.46, 0.09, 0.43], [0, 0.18, 0], { sides: 16 });
            kit.post('light', [0.28, 0.04], [0, 0.42, 0], { sides: 12, lit: true });
          });
        }
        // Keep the reflections translucent so they cast no shadow on his forehead.
        const shine = { glow: 0.8, clear: 0.05 };
        const glint = angle => [1.51 * Math.cos(angle), 1.51 * Math.sin(angle), 1.07];
        for (let i = 0; i < 6; i++) kit.bar('lamp', glint(1.9 + i * 0.1), glint(2.005 + i * 0.1), 0.09, shine);
        for (const angle of [1.9, 2.5, 2.65]) kit.ball('lamp', 0.048, glint(angle), shine);
        for (let i = 0; i < 3; i++) kit.bar('pane', glint(5.4 + i * 0.1), glint(5.505 + i * 0.1), 0.05, { glow: 0.75, clear: 0.38 });
      });
      kit.moving({ at: [0, 2.3, 0], lean: 0.3, tilt: 0.06 }, way => {
        way.ring('gold', [2.72, 0.065], [0, 0, 0], { sides: 48, glow: 0.72 });
        way.group({ at: [2.72, 0, 0], lean: -0.65, tilt: -0.4 }, () => {
          way.ball('planet', 0.45, [0, 0, 0], { detail: 2, smooth: true, glow: 0.22 });
          way.spun('pane', [[0.46, 0], [0.436, 0.1], [0.406, 0.18]], [0, 0.04, 0], { sides: 20, glow: 0.34 });
          way.spun('solar', [[0.406, 0], [0.441, 0.08]], [0, -0.22, 0], { sides: 20 });
          way.ring('gold', [0.68, 0.11], [0, 0, 0], { sides: 24, glow: 0.55 });
          way.ring('ivory', [0.8, 0.04], [0, 0, 0], { sides: 24, glow: 0.62 });
        });
      }, (way, t) => {
        way.rotation.y = t * 0.16;
      });
      kit.light('ivory', 1.32, [-0.56, 3, -0.2], { strength: 1.25, day: 0.6 });
    });
  },

  keepsake(kit, { index }) {
    kit.post('metal', [0.36, 0.08], [0, 0, 0], { sides: 12 });
    kit.post('light', [0.25, 0.03], [0, 0.08, 0], { sides: 12, lit: true });
    kit.cone('light', [0.28, 0.5], [0, 0.6, 0], { sides: 12, tilt: Math.PI, clear: 0.8, lit: true });
    kit.group({ at: [0, 0.001, 0], sway: 0.05 }, () => kit.group({ at: [0, 0.62, 0] }, satellites[index % satellites.length]));
    kit.light('light', 1.3, [0, 0.5, 0.3], { strength: 0.6, day: 0 });
  },

  // The plan, drawn in light on the ground it is for.
  site(kit) {
    const corners = [[-1.65, 1.5], [1.65, 1.5], [1.65, -1.5], [-1.65, -1.5]];
    kit.box('planning', [3.3, 0.012, 3], [0, 0.05, 0], { glow: 0.6, clear: 0.84 });
    for (const share of [-1, 1]) {
      kit.box('planning', [0.03, 0.015, 3], [share * 0.55, 0.055, 0], { glow: 0.7, clear: 0.4 });
      kit.box('planning', [3.3, 0.015, 0.03], [0, 0.055, share * 0.5], { glow: 0.7, clear: 0.4 });
    }
    corners.forEach(([x, z], i) => {
      circle(3, angle => kit.bar('metal', [x, 0.5, z], [x + Math.cos(angle) * 0.26, 0, z + Math.sin(angle) * 0.26], 0.05), 0.5);
      kit.post('hull', [0.13, 0.22], [x, 0.44, z], { sides: 8 });
      kit.ball('planning', 0.11, [x, 0.72, z], { detail: 1, glow: 0.9 });
      const [nx, nz] = corners[(i + 1) % 4];
      kit.bar('planning', [x, 0.56, z], [nx, 0.56, nz], 0.035, { glow: 0.9 });
    });
    // The table they all look at.
    kit.group({ at: [1.9, 0, 1.9], turn: FRONT }, () => {
      kit.post('hull', [0.36, 0.42, 0.26], [0, 0, 0], { sides: 10 });
      kit.post('hull', [0.4, 0.14, 0.62], [0, 0.4, 0], { sides: 14 });
      kit.post('monolith', [0.56, 0.02], [0, 0.535, 0], { sides: 14 });
      kit.post('planning', [0.46, 0.02], [0, 0.55, 0], { sides: 14, glow: 0.5 });
      kit.moving({ at: [0, 1.05, 0] }, model => {
        model.post('planning', [0.15, 0.36], [0, -0.26, 0], { sides: 8, glow: 0.7 });
        model.cone('planning', [0.15, 0.3], [0, 0.1, 0], { sides: 8, glow: 0.7 });
        circle(3, angle => model.group({ turn: angle }, () => model.wedge('planning', [0.03, 0.24, 0.16], [0, -0.3, 0.2], { glow: 0.7 })));
        model.group({ lean: 0.3 }, () => model.ring('planning', [0.44, 0.03], [0, 0, 0], { sides: 20, glow: 0.7 }));
      }, (model, t) => {
        model.rotation.y = t * 0.4;
      });
      kit.light('planning', 2.6, [0, 0.9, 0], { strength: 0.8, halo: 0.8, day: 0 });
    });
    kit.light('planning', 3.4, [0, 0.3, 0], { strength: 0.35, day: 0 });
  },

  hall(kit, place) {
    // The first draw still picks the run's original family. Pick the layout
    // and bearing before looking at its state, so the blueprint survives a build.
    const family = kit.pick([[garden, orchard, nursery], [rocket, shuttle, twins], [station, centrifuge, observatory]]);
    const design = kit.pick(family);
    kit.group({ turn: kit.random(-0.38, 0.38) }, () => drawHall(kit, place, design));
  },

  works(kit, { level }) {
    const top = builtTo[level - 1];
    // A crane that hangs the next module in its place.
    kit.group({ at: [2.35, 0, -1.75] }, () => {
      const floors = Math.ceil((top + 1.5) / 0.9);
      const tall = 0.14 + floors * 0.9;
      kit.post('stone', [0.66, 0.16], [0, 0, 0], { sides: 8 });
      lattice(kit, 'rig', [0, 0.14, 0], 0.5, floors);
      kit.post('hull', [0.42, 0.16], [0, tall, 0], { sides: 10 });
      kit.moving({ at: [0, tall + 0.16, 0] }, arm => {
        arm.box('hull', [0.52, 0.5, 0.6], [0.02, 0, 0.12], { round: 0.08 });
        arm.box('glass', [0.36, 0.22, 0.03], [0.02, 0.2, 0.425], { lit: true });
        for (const x of [-0.17, 0.17]) arm.bar('rig', [x, 0.56, -1.5], [x, 0.56, 3.3], 0.08);
        arm.bar('rig', [0, 0.92, -0.3], [0, 0.78, 3.2], 0.07);
        for (let i = 0; i < 6; i++) arm.bar('rig', [i % 2 ? -0.17 : 0.17, 0.56, 0.3 + i * 0.5], [0, 0.88, 0.55 + i * 0.5], 0.05);
        arm.bar('rig', [0, 0.92, -0.3], [0, 0.56, -1.45], 0.06);
        arm.box('boot', [0.5, 0.44, 0.44], [0, 0.22, -1.4]);
        arm.ball('light', 0.09, [0, 0.72, 3.36], { detail: 0, glow: 1, blink: 0.3 });
        const reach = t => 1.7 + Math.sin(t * 0.32) * 0.75;
        arm.moving({ at: [0, 0.52, 2.7] }, rope => rope.bar('metal', [0, 0, 0], [0, -1, 0], 0.04), (rope, t) => {
          rope.scale.y = reach(t);
        });
        arm.moving({ at: [0, 0.52, 2.7] }, load => {
          load.post('hull', [0.32, 0.9], [-0.45, -0.34, 0], { lean: -TURN, sides: 10 });
          for (const x of [-0.3, 0.2]) load.post('roof', [0.335, 0.12], [x, -0.34, 0], { lean: -TURN, sides: 10 });
          load.box('metal', [0.6, 0.06, 0.1], [0, -0.03, 0]);
        }, (load, t) => {
          load.position.y = -reach(t);
          load.rotation.y = 0.8 + Math.sin(t * 0.5) * 0.25;
        });
      }, (arm, t) => {
        arm.rotation.y = -0.75 + Math.sin(t * 0.21) * 0.8;
      });
    });
    // An arm that welds, and the sparks it makes.
    kit.group({ at: [-1.5, 0, 2.5], turn: 2.5 }, () => {
      kit.post('stone', [0.5, 0.12], [0, 0, 0], { sides: 8 });
      kit.post('rig', [0.3, 0.42, 0.24], [0, 0.12, 0], { sides: 8 });
      kit.moving({ at: [0, 0.6, 0] }, arm => {
        arm.ball('hull', 0.22, [0, 0, 0], { detail: 0 });
        arm.bar('rig', [0, 0, 0], [0, 1.2, -0.42], 0.19);
        arm.ball('hull', 0.19, [0, 1.2, -0.42], { detail: 0 });
        arm.bar('rig', [0, 1.2, -0.42], [0, 0.92, 0.72], 0.15);
        arm.ball('hull', 0.13, [0, 0.92, 0.72], { detail: 0 });
        arm.bar('metal', [0, 0.92, 0.72], [0, 0.62, 0.96], 0.09);
        arm.ball('working', 0.09, [0, 0.58, 1], { detail: 0, glow: 1, blink: 1.3 });
        arm.smoke('working', [0, 0.56, 1], { size: 0.05, height: -0.8, count: 5, speed: 0.7, glow: 1 });
      }, (arm, t) => {
        arm.rotation.y = Math.sin(t * 0.27) * 0.4;
        arm.rotation.x = Math.sin(t * 0.43) * 0.08;
      });
      kit.light('working', 2.2, [0, 1.1, 1], { strength: 0.8, halo: 0.8, day: 0.1, flicker: 0.3 });
    });
    // What comes next.
    for (const [x, y, z] of [[2.5, 0, 1.6], [2.5, 0, 2.3], [2.5, 0.52, 1.95]]) {
      kit.box('hull', [0.62, 0.5, 0.6], [x, y, z], { round: 0.06 });
      kit.box('roof', [0.64, 0.12, 0.62], [x, y + 0.2, z]);
    }
  },

  // Mission Control, with a room that sees all the way around.
  tower(kit) {
    kit.shade([2.7, 2.7], [0, 0.05, 0], 0.4);
    kit.post('stone', [1.1, 0.16], [0, 0, 0], { sides: 12 });
    kit.spun('hull', [[0.86, 0], [0.5, 0.6], [0.36, 1.6], [0.36, 2.6], [0.62, 3.05]], [0, 0.16, 0], { sides: 12 });
    for (const y of [1.2, 1.85]) kit.post('reviewing', [y > 1.5 ? 0.375 : 0.42, 0.24, y > 1.5 ? 0.37 : 0.39], [0, y, 0], { sides: 12, glow: 0.55 });
    kit.group({ turn: FRONT }, () => {
      kit.box('hull', [0.62, 0.7, 0.5], [0, 0.16, 0.62], { round: 0.08 });
      kit.box('door', [0.36, 0.5, 0.05], [0, 0.18, 0.86]);
    });
    kit.post('hull', [0.8, 0.14, 0.86], [0, 3.18, 0], { sides: 12 });
    kit.spun('reviewing', [[0.78, 0], [1.08, 0.7]], [0, 3.32, 0], { sides: 12, glow: 0.8 });
    circle(12, angle => kit.bar('hull', spot(angle, 0.8, 3.3), spot(angle, 1.11, 4.04), 0.06), TAU / 24);
    kit.post('hull', [1.24, 0.14], [0, 4.02, 0], { sides: 12 });
    kit.post('roof', [1.02, 0.12, 0.8], [0, 4.16, 0], { sides: 12 });
    kit.light('reviewing', 2.8, [0, 3.7, 0], { strength: 0.8, halo: 2.2, day: 0.3 });
    kit.moving({ at: [0, 4.28, 0] }, scan => {
      scan.post('metal', [0.1, 0.36], [0, 0, 0]);
      scan.group({ at: [0, 0.62, 0.06], tilt: TURN - 0.25 }, () => {
        scan.spun('hull', [[0.1, 0], [0.5, 0.12], [0.68, 0.32], [0.6, 0.32], [0.4, 0.14], [0.001, 0.06]], [0, 0, 0], { sides: 14 });
        scan.bar('metal', [0, 0.04, 0], [0, 0.5, 0], 0.05);
        scan.ball('reviewing', 0.11, [0, 0.54, 0], { detail: 1, glow: 1 });
      });
      scan.ray('reviewing', [11, 3.6], [0, 0.6, 0.4], { tilt: 0.44, strength: 1.5, day: 0.6 });
    }, (scan, t) => {
      scan.rotation.y = t * 0.4;
    });
  },

  // One large button, and nobody else can press it.
  signal(kit) {
    kit.pulse('waiting', 3.4, [0, 0.12, 0]);
    kit.post('boot', [1.16, 0.14], [0, 0, 0], { sides: 16 });
    kit.spun('hull', [[1.06, 0], [1.02, 0.34], [0.84, 0.5]], [0, 0.12, 0], { sides: 16 });
    circle(16, (angle, i) => i % 2 && kit.box('waiting', [0.36, 0.2, 0.06], spot(angle, 1.02, 0.18), { turn: TURN - angle, glow: 0.7 }));
    kit.post('metal', [0.76, 0.12], [0, 0.6, 0], { sides: 16 });
    kit.dome('waiting', [0.68, 0.62], [0, 0.7, 0], { sides: 16, detail: 5, glow: 0.75 });
    kit.light('waiting', 9, [0, 1.2, 0], { strength: 1.15, day: 0.3, flicker: 0.06 });
    kit.light('waiting', 1, [0, 1.1, 0], { strength: 0.8, halo: 2.6, day: 0.3 });
    kit.ray('waiting', [10, 2.2], [0, 0.8, 0], { tilt: -TURN, strength: 0.6, day: 0.9 });
    kit.moving({ at: [0, 2.1, 0], turn: FRONT }, arrow => {
      arrow.slab('waiting', [[-0.78, 0], [0.78, 0], [0, 0.92]], 0.32, [0, 0.92, -0.16], { tilt: TURN, glow: 0.85 });
      arrow.box('waiting', [0.6, 1.05, 0.32], [0, 0.92, 0], { glow: 0.85 });
    }, (arrow, t) => {
      arrow.position.y = Math.sin(t * 1.5) * 0.28;
    });
  },

  // Every desk in Mission Control says go.
  bunting(kit) {
    kit.group({ at: [1.95, 0, 1.95], turn: FRONT }, () => {
      for (const x of [-1, 1]) {
        kit.post('stone', [0.24, 0.12], [x, 0, 0], { sides: 8 });
        kit.bar('metal', [x, 0.1, 0], [x, 1.6, 0], 0.12);
      }
      kit.box('hull', [2.76, 1.56, 0.16], [0, 1.5, 0], { round: 0.06 });
      kit.box('monolith', [2.5, 1.3, 0.05], [0, 1.63, 0.08]);
      const letter = (x, strokes) => {
        for (const [dx, y, w, h] of strokes) kit.box('ready', [w, h, 0.07], [x + dx, 1.78 + y, 0.12], { glow: 1 });
      };
      const round = [[-0.32, 0, 0.2, 1], [0, 0.8, 0.84, 0.2], [0, 0, 0.84, 0.2]];
      letter(-0.56, [...round, [0.32, 0, 0.2, 0.52], [0.2, 0.4, 0.44, 0.17]]);
      letter(0.56, [...round, [0.32, 0, 0.2, 1]]);
      kit.light('ready', 3, [0, 1.4, 0.8], { strength: 0.8, halo: 2.4, day: 0.08 });
    });
    // Lights to land by, or to leave by.
    for (let i = 0; i < 9; i++) {
      const [x, , z] = spot(-0.35 + i * 0.285, 3.45);
      kit.post('metal', [0.09, 0.2], [x + 0.2, 0, z + 0.2], { sides: 6 });
      kit.ball('ready', 0.12, [x + 0.2, 0.27, z + 0.2], { detail: 1, glow: 1, blink: 0.3 });
    }
    kit.light('ready', 4.6, [2.4, 1, 0.4], { strength: 0.5, day: 0.05 });
    kit.light('ready', 4.6, [0.4, 1, 2.6], { strength: 0.5, day: 0.05 });
  },

  // One small step. There is no wind, so a bar holds the flag up.
  flag(kit) {
    kit.group({ at: [2.05, 0, 2.05], turn: FRONT }, () => {
      kit.post('rim', [0.66, 0.16, 0.34], [0, 0, 0], { sides: 9 });
      kit.bar('metal', [0, 0.1, 0], [0, 4.5, 0], 0.1);
      kit.bar('metal', [0, 4.42, 0], [2.06, 4.42, 0], 0.07);
      kit.ball('gold', 0.12, [0, 4.54, 0], { detail: 0 });
      for (let i = 0; i < 5; i++) kit.box('done', [0.43, 1.3, 0.04], [0.23 + i * 0.4, 3.1, 0], { turn: i % 2 ? 0.36 : -0.36, glow: 0.45, shade: i % 2 ? 1.05 : 0.9 });
      star(kit, [1.03, 3.75, 0.14], 0.4, 0.8);
      kit.light('done', 3.2, [0.6, 2, 0.4], { strength: 0.6, halo: 1.2, day: 0 });
      // The steps that led to it.
      for (let i = 0; i < 6; i++) kit.box('track', [0.13, 0.012, 0.26], [0.6 + i * 0.27, 0.05, 0.5 + (i % 2) * 0.24], { turn: 1.4, shade: 0.86 });
    });
  },

  // It came down faster than it went up.
  ruin(kit, { level, state }) {
    const size = 1.02 + level * 0.07;
    kit.shade([5, 4.8], [0.1, 0.06, 0.1], 0.5);
    kit.post('rim', [2.3, 0.16, 1.9], [0, 0, 0], { sides: 13 });
    kit.post('crater', [1.82, 0.17], [0, 0, 0], { sides: 13 });
    kit.post('soil', [1.3, 0.18], [0.05, 0, 0.05], { sides: 11 });
    kit.group({ at: [-0.1, -0.35, -0.15], tilt: 0.16, lean: 0.34, turn: 0.4, scale: size }, () => {
      kit.post('hull', [0.52, 1.5], [0, 0.4, 0], { sides: 12 });
      kit.post('roof', [0.535, 0.2], [0, 0.85, 0], { sides: 12 });
      kit.post('hull', [0.52, 0.8, 0.44], [0, 1.9, 0], { sides: 12, shade: 0.92 });
      kit.post('boot', [0.53, 0.34], [0, 1.66, 0], { sides: 12 });
      circle(4, angle => kit.group({ at: [0, 1.75, 0], turn: angle }, () => kit.slab('roof', [[0, -0.05], [0, 0.85], [-0.62, 1.15], [-1, 0.75], [-0.75, 0]], 0.1, [0.05, 0, 0.36], { lean: -TURN })), 0.4);
      circle(3, angle => kit.post('boot', [0.13, 0.3, 0.2], spot(angle, 0.24, 2.68), { sides: 8 }));
      kit.smoke('smoke', [0, 2.8, 0], { size: 0.36, height: 3, count: 6, speed: 0.08 });
      kit.group({ turn: FRONT }, () => {
        kit.post('metal', [0.2, 0.06], [0, 1.4, 0.5], { tilt: TURN, sides: 10 });
        kit.post('monolith', [0.15, 0.07], [0, 1.4, 0.51], { tilt: TURN, sides: 10 });
      });
    });
    for (let i = 0; i < 10; i++) {
      const [x, , z] = spot(kit.random(-0.6, 2.2), kit.random(1.4, 2.4));
      if (i % 3) kit.box(i % 2 ? 'hull' : 'roof', [kit.random(0.3, 0.6), 0.06, kit.random(0.2, 0.4)], [x, 0.14, z], { turn: i * 1.3, tilt: kit.random(-0.4, 0.4), shade: 0.88 });
      else boulder(kit, [x, 0, z], kit.random(0.14, 0.26));
    }
    if (state !== 'failed') return;
    // A fence of light keeps everyone out.
    for (const [x, z, turn] of [[2.55, 0.9, 1.1], [1.9, 2.25, 0.7], [0.55, 2.85, 0.2]]) {
      kit.group({ at: [x, 0, z], turn }, () => {
        for (const side of [-0.52, 0.52]) {
          kit.post('boot', [0.13, 0.08], [side, 0, 0], { sides: 6 });
          kit.bar('hull', [side, 0.05, 0], [side, 0.86, 0], 0.1);
          kit.ball('failed', 0.11, [side, 0.94, 0], { detail: 0, glow: 1, blink: 0.4 });
        }
        for (const y of [0.3, 0.6]) kit.box('failed', [1.04, 0.12, 0.05], [0, y, 0], { glow: 0.6 });
      });
    }
    kit.light('failed', 3.6, [1.9, 0.6, 1.9], { strength: 0.8, day: 0.08 });
  },

  home(kit, { awake }) {
    kit.shade([1.7, 1.7], [0, 0.05, 0], 0.34);
    const glow = awake ? 'light' : false;
    const kind = kit.pick(['capsule', 'can', 'bubble']);
    if (kind === 'capsule') {
      // A capsule that already made its trip.
      kit.post('boot', [0.62, 0.12, 0.68], [0, 0, 0], { sides: 12 });
      kit.post('crew', [0.68, 0.76, 0.27], [0, 0.12, 0], { sides: 12 });
      kit.post('hull', [0.61, 0.09, 0.57], [0, 0.26, 0], { sides: 12 });
      kit.post('metal', [0.24, 0.14, 0.2], [0, 0.88, 0], { sides: 10 });
      kit.box('hull', [0.36, 0.42, 0.06], [0, 0.18, 0.55], { tilt: -0.5 });
      kit.box('glass', [0.24, 0.28, 0.04], [0, 0.25, 0.55], { tilt: -0.5, lit: glow });
    } else if (kind === 'can') {
      // A can on legs.
      for (const z of [-0.42, 0.34]) for (const x of [-0.3, 0.3]) kit.bar('metal', [x * 0.7, 0.4, z], [x * 1.4, 0, z], 0.07);
      kit.post('crew', [0.46, 1.05], [0, 0.58, -0.58], { tilt: TURN, sides: 12 });
      for (const z of [-0.6, 0.38]) kit.post('hull', [0.48, 0.12], [0, 0.58, z], { tilt: TURN, sides: 12 });
      kit.post('glass', [0.26, 0.05], [0, 0.58, 0.49], { tilt: TURN, sides: 12, lit: glow });
      kit.group({ at: [0, 1.06, -0.15] }, () => solar(kit, 2, [0.4, 0.5], [0, 0.06, 0], { tilt: 0.3 }));
    } else {
      // A bubble with a way in.
      kit.post('hull', [0.62, 0.16], [0, 0, -0.08], { sides: 12 });
      kit.dome('crew', [0.58, 0.68], [0, 0.14, -0.08], { sides: 12, detail: 4 });
      kit.post('hull', [0.17, 0.08], [0, 0.78, -0.08], { sides: 8 });
      kit.box('hull', [0.46, 0.52, 0.36], [0, 0, 0.46], { round: 0.08 });
      kit.box('glass', [0.28, 0.36, 0.04], [0, 0.05, 0.64], { lit: glow });
    }
    kit.bar('metal', [0.7, 0, 0.4], [0.7, 0.78, 0.4], 0.05);
    kit.ball('light', 0.085, [0.7, 0.84, 0.4], { detail: 0, lit: awake });
    if (awake) kit.light('light', 1.7, [0.3, 0.5, 0.75], { strength: 0.8, halo: 0.42, day: 0 });
  },

  worker(kit, { role, index }) {
    if (role === 'clearer') {
      // Someone has to keep the moon clean.
      astronaut(kit, { suit: 'vest' });
      kit.post('metal', [0.15, 0.42], [0, 0.26, -0.36], { sides: 8 });
      kit.bar('boot', [0.27, 0.34, 0.12], [0.3, 0.06, 0.52], 0.06);
      kit.box('metal', [0.3, 0.06, 0.14], [0.3, 0, 0.56]);
    } else if (role === 'reviewer') {
      // Sheila looks at everything twice.
      astronaut(kit, { suit: 'reviewing', hair: true });
      kit.bar('gold', [0.1, 0.82, 0.26], [0.16, 0.86, 0.58], 0.09, { sides: 8 });
      kit.bar('metal', [0.15, 0.855, 0.54], [0.165, 0.862, 0.62], 0.13, { sides: 8 });
    } else {
      astronaut(kit, { suit: 'crew', face: index === 1 ? 'gold' : 'skin', hair: index === 2 });
      if (index === 0) kit.bar('metal', [0.27, 0.2, 0.12], [0.29, 0.74, 0.2], 0.06).box('metal', [0.2, 0.09, 0.09], [0.29, 0.72, 0.2]);
      if (index === 1) kit.bar('metal', [0.16, 1, -0.05], [0.2, 1.26, -0.05], 0.03).ball('light', 0.045, [0.2, 1.28, -0.05], { detail: 0, glow: 0.8 });
      if (index === 2) kit.box('gold', [0.26, 0.22, 0.2], [0, 0.24, 0.27]);
    }
  },

  // A tug that needs no road.
  wagon(kit, { cargo }) {
    kit.group({ at: [0, -0.35, 0] }, () => {
      kit.box('vest', [0.94, 0.2, 2.5], [0, 0, -0.05], { round: 0.06 });
      kit.box('boot', [0.78, 0.03, 1.3], [0, 0.2, -0.52]);
      for (const side of [-1, 1]) kit.box('hull', [0.08, 0.22, 1.36], [side * 0.44, 0.18, -0.52]);
      kit.box('hull', [0.92, 0.4, 0.74], [0, 0.18, 0.72], { round: 0.1 });
      kit.group({ at: [0, 0.1, 0.72], scale: 0.86 }, () => {
        kit.ball('skin.1', 0.2, [0, 0.82, 0]);
        for (const side of [-1, 1]) kit.cone('skin.1', [0.07, 0.24], [side * 0.15, 0.82, 0], { sides: 4, lean: side * -1.15 });
      });
      kit.dome('pane', [0.4, 0.46], [0, 0.56, 0.72], { sides: 12, detail: 4, clear: 0.6 });
      for (const x of [-0.5, 0.5]) {
        for (const z of [-1, 0.85]) {
          kit.post('metal', [0.1, 0.26, 0.15], [x, -0.12, z], { sides: 8 });
          kit.cone('light', [0.1, 0.42], [x, -0.12, z], { sides: 6, tilt: Math.PI, glow: 0.9, clear: 0.3 });
        }
        kit.box('light', [0.14, 0.09, 0.03], [x * 0.56, 0.3, 1.1], { glow: 1 });
      }
      kit.light('light', 2.4, [0, 0.2, 0], { strength: 0.7, halo: 1.2, day: 0.1 });
      if (cargo === 'rubble') {
        for (let i = 0; i < 11; i++) {
          const wide = kit.random(0.2, 0.36);
          kit.box(['hull', 'boot', 'roof', 'rock'][i % 4], [wide * 1.2, wide * 0.6, wide], [kit.random(-0.24, 0.24), 0.22 + (i > 6 ? 0.18 : 0), kit.random(-1, 0)], { turn: i, tilt: 0.3 });
        }
      } else if (cargo === 'keepsake') {
        kit.group({ at: [0, 0.22, -0.52], scale: 0.9 }, () => kit.part('keepsake', { index: 0 }));
      } else {
        for (const z of [-0.85, -0.3]) kit.box('gold', [0.42, 0.3, 0.38], [0, 0.22, z], { round: 0.04 });
      }
    });
  },

  roamer(kit, { index }) {
    if (index % 4 === 0) {
      // An old satellite on its round.
      kit.group({ at: [0, 0.6, 0], scale: 1.5, lean: 0.16 }, () => {
        kit.box('gold', [0.4, 0.42, 0.62], [0, -0.2, 0]);
        kit.bar('metal', [-0.5, 0, 0], [0.5, 0, 0], 0.07);
        for (const side of [-1, 1]) solar(kit, 3, [0.36, 0.62], [side * 0.86, 0, 0], { tilt: 0.3 });
        dish(kit, 0.3, { at: [0, 0.22, 0.1], tilt: 0.5 });
        kit.ball('light', 0.07, [0, -0.02, 0.36], { detail: 0, glow: 1, blink: 0.4 });
      });
    } else if (index % 4 === 1) {
      // Nobody asks where they come from.
      kit.spun('hull', [[0.3, 0], [0.8, 0.16], [1.26, 0.36], [0.8, 0.56], [0.5, 0.62]], [0, 0, 0], { sides: 18 });
      kit.spun('roof.1', [[1.24, 0], [1.24, 0.06]], [0, 0.33, 0], { sides: 18 });
      circle(8, angle => kit.ball('light', 0.08, spot(angle, 1.02, 0.5), { detail: 0, glow: 1, blink: 0.35 }));
      kit.group({ at: [0, 0.26, 0], scale: 1.3 }, () => {
        kit.ball('skin.0', 0.2, [0, 0.48, 0]);
        for (const side of [-1, 1]) kit.cone('skin.0', [0.07, 0.24], [side * 0.15, 0.48, 0], { sides: 4, lean: side * -1.15 });
        kit.box('brow', [0.22, 0.05, 0.05], [0, 0.53, 0.16]);
      });
      kit.dome('pane', [0.56, 0.6], [0, 0.6, 0], { sides: 14, detail: 4, clear: 0.66 });
      kit.light('light', 3, [0, 0, 0], { strength: 0.6, halo: 1.6, day: 0 });
    } else if (index % 4 === 2) {
      // An icy visitor with a glowing tail.
      kit.group({ at: [0, 0.8, 0] }, () => {
        kit.ball('ice', 0.42, [0, 0, 0], { detail: 1, glow: 0.7 });
        kit.cone('ice', [0.4, 5.2], [0, 0, 0], { tilt: -TURN, sides: 8, glow: 0.5, clear: 0.6 });
        kit.cone('ice', [0.24, 3.4], [0, 0, 0], { tilt: -TURN, sides: 6, glow: 0.8, clear: 0.4 });
        kit.light('ice', 3.4, [0, 0, 0], { strength: 0.5, halo: 2, day: 0 });
      });
    } else {
      // Off duty.
      kit.group({ at: [0, 0, 0], tilt: 0.7, scale: 1.7 }, () => {
        astronaut(kit, { suit: 'crew.2' });
        for (const side of [-1, 1]) {
          kit.post('metal', [0.05, 0.12, 0.08], [side * 0.1, 0.15, -0.26], { sides: 6 });
          kit.cone('light', [0.06, 0.32], [side * 0.1, 0.16, -0.26], { sides: 6, tilt: Math.PI, glow: 1 });
        }
      });
      kit.light('light', 2, [0, 0, -0.4], { strength: 0.6, halo: 1, day: 0 });
    }
  },
};

/** By day the base is a plate in a flight manual. By night it is out there. */
export const agents = {
  // Fade stray rocks at the top of the canvas into the sky above it.
  backdrop: () => 'linear-gradient(var(--bg), transparent 13%)',
  night: { water: '#070b1c' },
  // Each berth gets a complete craft, including the boosters and nose cone.
  // Scale the tall ones back into the area the nameplate makes selectable.
  scale: 1.08,
  hall(kit, place) {
    parts.hall(kit, { ...place, level: 5, state: place.state === 'queued' ? 'planning' : place.state });
  },
  edge(kit) {
    // Fragments trailing a cratered asteroid.
    kit.group({ scale: kit.random(.65, 1.24), tilt: -.24 }, () => {
      kit.spun('rock', [[.7, -.74], [1.42, -.18], [1.26, .46], [.89, .72], [0, .72]], [0, 0, 0], { sides: 7 });
      crater(kit, [-.16, .72, 0], .49);
      for (const x of [1.38, 1.96, 2.4, 3.1]) boulder(kit, [x, kit.random(-.3, .42), kit.random(-.8, .8)], kit.random(.1, .44));
    });
  },
  ground(kit, { centre }) {
    kit.spun('boot', [[2.75, -1.5], [4.45, -.7], [4.45, -.21], [4.2, -.08]], [0, 0, 0], { sides: 24 });
    kit.post('metal', [4.25, .21], [0, -.25, 0], { sides: 24 });
    kit.post('ground', [3.98, .1], [0, -.1, 0], { sides: 24 });
    kit.ring('light', [3.64, .075], [0, .04, 0], { glow: .75, sides: 36 });
    circle(24, (turn, i) => kit.group({ turn }, () => {
      kit.box('mark', [i % 3 ? .07 : .21, .015, i % 3 ? .22 : .43], [0, 0, 3.31]);
      kit.box('hull', [1.06, .35, .54], [0, -.31, 4.23]);
      if (i % 3) kit.box('light', [.85, .1, .07], [0, -.21, 4.5], { glow: .94 });
      else kit.box('stripe', [.38, .4, .56], [0, -.32, 4.23]);
    }));
    if (centre) return;
    kit.group({ at: [3.06, .03, -1.32], turn: TURN }, rover);
    kit.group({ at: [-1.3, 0, -3.16], turn: FRONT, scale: 1.2 }, kit.pick(machines));
  },
  // A pressurised passage with a lit spine and two locking collars.
  bridge(kit, { length }) {
    kit.post('hull', [.64, length + 1.4], [0, .29, -.7], { tilt: TURN, sides: 12 });
    kit.post('glass', [.66, length - .8], [0, .29, .4], { tilt: TURN, sides: 12 });
    for (const x of [-.46, .46]) kit.box('light', [.09, .1, length], [x, .73, length / 2], { glow: .8 });
    for (const z of [.3, length - .3]) {
      kit.ring('boot', [.69, .21], [0, .29, z], { tilt: TURN, sides: 12 });
      kit.ring('gold', [.78, .08], [0, .29, z], { tilt: TURN, sides: 12 });
    }
    for (let i = 1; i < 4; i++) kit.ring('hull', [.68, .12], [0, .29, length * i / 4], { tilt: TURN, sides: 12 });
  },
  landmark(kit) {
    parts.landmark(kit);
    kit.group({ turn: FRONT }, () => {
      for (const side of [-1, 1]) {
        // The arrays hinge on a boom behind the visor, clear of the airlocks.
        kit.bar('hull', [0, .72, -.9], [side * 5.12, .72, -.9], .18);
        kit.bar('gold', [side * 1.6, .82, -.9], [side * 3, .82, -.9], .23);
        for (const z of [-1, 1]) {
          solar(kit, 5, [.68, 1.24], [side * 3.97, .78 - z * .39, -.9 + z * .61], { tilt: .57 });
        }
      }
    });
  },
};

export default color => {
  const night = parseInt(color('--bg').slice(1, 3), 16) < 128;
  // The theme has one blue for Building and In review, and its yellow and its red are close to the amber of a run that needs you.
  const signs = night
    ? { planning: '#ffe7a3', film: '#111a35', working: '#4c9fff', failed: '#ff6078' }
    : { planning: '#b58a00', film: '#fbf7ec', working: '#3481f0', failed: '#f0566a' };
  return {
    around: night ? 'space' : 'grid',
    air: { day: 'none', night: 'sparks' },
    travel: 'air',
    light: { from: [-0.52, 0.66, 0.6] },
    look: night ? {} : { edges: { color: 'line', width: 1, strength: 0.48 } },
    day: {
      ground: '#d5d9d7', soil: '#5e7280', rock: '#96a8b0', stone: '#a3b5bc', path: '#f6efdd',
      water: '#f6efdd', shallow: '#abc4cd', deep: '#e4d6b9', foam: '#fff8e6',
      roof: ['#1f5f7a', '#6b4f9c', '#2f8279', '#4d5b76'], accent: '#1f5f7a', door: '#1f5f7a', glass: '#3f7d93', metal: '#738e9b',
      leaf: ['#5d8a4a', '#79a350', '#3f7a5f'], trunk: '#7a5a3f', flower: ['#e58a7a', '#ffffff', '#f0c04a'],
      skin: ['#6fae44', '#5f9a3f', '#86bb57', '#4f8436'], vest: '#ff7a2f',
      light: '#2f9fb8', smoke: '#f1eee4', sun: '#fffdf6', sky: '#ffffff', haze: '#efe6d0',
      // Of its own
      line: '#172b39', hull: '#fffaf0', pane: '#a9d5de', rim: '#ecebe2', crater: '#94a7af', ice: '#9fd3df', solar: '#1f4f7a', planet: '#2f6f9a',
      stripe: '#d8480f', gold: '#dba63e', boot: '#26394b', track: '#8d9da3', mark: '#729ca9', monolith: '#1d1a17',
      garden: '#7f9d56', gantry: '#1f5f7a', rig: '#dba63e', lamp: '#ffffff', hair: '#6b4330', brow: '#2c4a2e', ivory: '#fff8e6',
      ...signs,
    },
    night: {
      ground: '#485275', soil: '#161c39', rock: '#384361', stone: '#697ca1', path: '#2a3654',
      water: '#182459', shallow: '#26355a', deep: '#030613', foam: '#e8f0ff',
      roof: ['#235aaa', '#5d4db7', '#187c87', '#335788'], accent: '#62d6e8', door: '#27518a', glass: '#111a35', metal: '#819ac0',
      leaf: ['#4eac80', '#88c568', '#379a91'], trunk: '#4a3f52', flower: ['#ed8399', '#c9c7f1', '#f2c778'],
      skin: ['#5f9a48', '#50863f', '#73a655', '#41703a'], crew: ['#b9463d', '#3274b0', '#bd8d26', '#7452ac', '#2c8767', '#bb648d'],
      light: '#8be4fb', smoke: '#56628c', sun: '#f6f2ff', sky: '#9cb5f5', haze: '#070b1c',
      // Of its own
      hull: '#c7d6f3', pane: '#74c7e9', rim: '#65739a', crater: '#242d50', ice: '#71d2ee', solar: '#2856ad', planet: '#3f7fd0',
      stripe: '#ed6940', gold: '#e9b85b', boot: '#152044', track: '#253355', mark: '#6193bf', monolith: '#0a0d1a',
      garden: '#355a48', gantry: '#4167a8', rig: '#95aad2', lamp: '#dff4ff', hair: '#5a3f3a', brow: '#1d3326', ivory: '#d9dcf0',
      ...signs,
    },
    parts,
  };
};
