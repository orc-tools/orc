// What there is where nobody lives: hills that rise out of the grid, pools,
// tunnels and palms with the light of the city along their leaves.
import { both, facets, FRONT, quad, spot, strip, TAU, tube, TURN } from './neon.js';

/** The same numbers every time, so a hill never changes its mind. */
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/**
 * Leaves around one point.
 * @param {number} count @param {number} up how high they rise before they bend @param {number} down how far they bend, or how much further they rise when it is negative
 * @returns {[object, object]} the leaves, and the line of light along each of them
 */
function crown(count, up, down, seed) {
  const roll = dice(seed);
  const [leaves, ribs] = [[], []];
  for (let i = 0; i < count; i++) {
    const [angle, long] = [((i + roll() * 0.45) / count) * TAU, 0.82 + roll() * 0.36];
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    // How far out, how high and how wide a leaf is at each of its joints.
    const joints = [[0.03, 0, 0.05], [0.42, up, 0.19], [0.82, up - down * 0.36, 0.14], [1.06, up - down, 0]];
    const at = ([far, high], side = 0, lift = 0) => [cos * far * long - sin * side, high * long - Math.abs(side) * 0.5 + lift, sin * far * long + cos * side];
    joints.slice(1).forEach((to, k) => {
      const from = joints[k];
      both(side => {
        const [a, b, c, d] = [at(from), at(to), at(to, side * to[2]), at(from, side * from[2])];
        leaves.push(...quad([a, b, c, d]), ...quad([d, c, b, a]));
      });
      ribs.push(...strip(at(from, 0, 0.025), at(to, 0, 0.025), 0.055));
    });
  }
  return [facets(leaves), facets(ribs)];
}
const PALMS = [crown(8, 0.2, 0.62, 11), crown(9, 0.3, 0.7, 5), crown(7, 0.12, 0.5, 23)];
const AGAVE = crown(9, 0.5, -0.24, 7);

const leaves = (kit, [blades, ribs]) => {
  kit.mesh('leaf', blades);
  kit.mesh('rib', ribs, [0, 0, 0], { lit: 'rib' });
};

/** A palm that leans a little. */
export function palm(kit, tall, lean = 0.16) {
  const at = share => [Math.sin(share * 1.5) * tall * lean, share * tall, 0];
  for (let i = 0; i < 4; i++) kit.bar('trunk', at(i / 4), at((i + 1) / 4), 0.21 - i * 0.027, { sides: 5, shade: 0.92 + (i % 2) * 0.16 });
  kit.group({ at: at(1), sway: 0.03, scale: 0.66 + tall * 0.2, turn: kit.random(0, TAU) }, () => leaves(kit, kit.pick(PALMS)));
}

function cactus(kit) {
  const tall = kit.random(1.2, 1.7);
  const arm = (side, from, to) => {
    kit.bar('leaf', [0, from, 0], [side * 0.42, from + 0.06, 0], 0.22, { sides: 6 });
    kit.post('leaf', [0.12, to - from], [side * 0.42, from, 0], { sides: 6 });
    kit.dome('rib', [0.12, 0.1], [side * 0.42, to, 0], { sides: 6, detail: 2, lit: 'rib' });
  };
  kit.post('leaf', [0.18, tall], [0, 0, 0], { sides: 7 });
  kit.dome('rib', [0.18, 0.14], [0, tall, 0], { sides: 7, detail: 2, lit: 'rib' });
  arm(-1, tall * 0.34, tall * 0.8);
  arm(1, tall * 0.5, tall * 0.92);
}

/** What is left of a temple, which every album cover had. */
function column(kit) {
  const tall = kit.random(0.7, 1.5);
  kit.box('marble', [0.74, 0.12, 0.74]);
  kit.post('marble', [0.3, 0.1], [0, 0.12, 0], { sides: 9, shade: 0.94 });
  kit.post('marble', [0.24, tall, 0.21], [0, 0.22, 0], { sides: 9 });
  if (tall > 1.1) {
    kit.post('marble', [0.22, 0.12, 0.33], [0, tall + 0.22, 0], { sides: 9 });
    kit.box('marble', [0.7, 0.12, 0.7], [0, tall + 0.34, 0]);
  } else kit.post('marble', [0.2, 0.62, 0.23], [0.62, 0.18, 0.3], { sides: 9, tilt: Math.PI / 2, turn: 0.7, shade: 0.94 });
}

function flamingo(kit) {
  kit.bar('jet', [0.03, 0, 0], [0.03, 0.42, 0], 0.035);
  kit.bar('pink', [-0.04, 0.42, 0], [-0.08, 0.24, 0.1], 0.035);
  kit.ball('pink', [0.14, 0.13, 0.22], [0, 0.52, -0.02], { detail: 1, tilt: -0.24 });
  const neck = [[0, 0.56, 0.16], [0, 0.72, 0.26], [0, 0.9, 0.2], [0, 1, 0.28]];
  for (let i = 1; i < neck.length; i++) kit.bar('pink', neck[i - 1], neck[i], 0.065);
  kit.ball('pink', 0.075, [0, 1.01, 0.3], { detail: 0 });
  kit.cone('jet', [0.04, 0.14], [0, 1, 0.34], { sides: 4, tilt: 2 });
}

// ── Hills ────────────────────────────────────────────────────────────────────────────────────────

/** How far apart the lines of a hill are. Every other one is a line of the block it stands on. */
const STEP = 0.8;

/** A piece of the grid, 4.8 wide, that rises into hills. @returns {[object, object, object]} the ground, and its lines along x and along z */
function hills(height, seed) {
  const roll = dice(seed);
  const high = Array.from({ length: 7 }, (_, i) => Array.from({ length: 7 }, (_, k) => (
    i % 6 && k % 6 ? Math.max(0, 1 - Math.hypot(i - 3, k - 3) / 3.3) ** 1.15 * height * (0.5 + roll()) : 0
  )));
  const at = (i, k, lift = 0) => [(i - 3) * STEP, high[i][k] + lift, (k - 3) * STEP];
  const [ground, across, along] = [[], [], []];
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 6; k++) {
      ground.push(...quad([at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)]));
      if (k) across.push(...strip(at(i, k, 0.04), at(i + 1, k, 0.04), 0.07));
      if (k) along.push(...strip(at(k, i, 0.04), at(k, i + 1, 0.04), 0.07));
    }
  }
  return [facets(ground), facets(across), facets(along)];
}
const HILLS = [hills(2.7, 3), hills(2.2, 19), hills(3.1, 41), hills(2.5, 77)];

/** An outline that is `w` and `d` to each side, with its corners cut. */
const cut = (w, d, by) => [[w - by, d], [w, d - by], [w, by - d], [w - by, -d], [by - w, -d], [-w, by - d], [-w, d - by], [by - w, d]];
const RIPPLES = facets([[-0.9, 0.5], [0.2, 0.05], [-0.7, -0.5]].flatMap(([x, z]) => [0, 1, 2].flatMap(i => (
  strip([x + i * 0.34, 0, z + (i % 2) * 0.12], [x + (i + 1) * 0.34, 0, z + ((i + 1) % 2) * 0.12], 0.06)
))));

/** A pool with its light on, and somewhere to lie. */
function pool(kit) {
  kit.slab('marble', cut(2.05, 1.35, 0.5), 0.13);
  kit.slab('pool', cut(1.8, 1.1, 0.4), 0.02, [0, 0.12, 0], { lit: 'deepend' });
  kit.mesh('foam', RIPPLES, [0, 0.155, 0], { lit: 'bluish.0' });
  kit.box('marble', [0.9, 0.06, 0.36], [-1.75, 0.3, 0]);
  kit.box('jet', [0.24, 0.2, 0.3], [-2.05, 0.12, 0]);
  both(side => kit.bar('chrome', [1.62, 0.1, side * 0.16], [1.72, 0.52, side * 0.16], 0.05));
  kit.group({ at: [0.72, 0.2, 0.42], turn: 0.6 }, () => {
    kit.ring('pink', [0.27, 0.17], [0, 0, 0], { sides: 9 });
    tube(kit, 'pink', [[0, 0.04, 0.27], [0, 0.42, 0.36], [0, 0.46, 0.5]], 0.09, {});
  });
  for (const [x, color] of [[-0.55, 'pink'], [0.75, 'violet']]) {
    kit.group({ at: [x, 0, 1.95], turn: Math.PI }, () => {
      kit.box(color, [0.46, 0.07, 0.8], [0, 0.2, 0.1]);
      kit.box(color, [0.46, 0.07, 0.5], [0, 0.23, -0.26], { tilt: 0.8 });
      kit.box('marble', [0.4, 0.2, 0.6], [0, 0, 0.1], { shade: 0.86 });
    });
  }
  kit.bar('chrome', [0.1, 0, 1.95], [0.1, 1.3, 1.95], 0.05);
  kit.cone('pink', [0.74, 0.34], [0.1, 1.2, 1.95], { sides: 8 });
  kit.cone('marble', [0.4, 0.19], [0.1, 1.37, 1.95], { sides: 8 });
  kit.light('deepend', 3.4, [0, 0.5, 0], { strength: 0.6, day: 0 });
}

/** A stretch of highway disappearing into a tunnel, in forced perspective. */
function tunnel(kit) {
  const line = [[-1, 0], [-1, 0.87], [-0.56, 1.31], [0.56, 1.31], [1, 0.87], [1, 0]];
  kit.group({ turn: kit.pick([0, TURN]) }, () => {
    kit.slab('road', [[-1.65, 2], [1.65, 2], [0.64, -2], [-0.64, -2]], 0.05);
    for (let i = 0; i < 5; i++) {
      const [z, r] = [1.6 - i * 0.8, 1.55 - i * 0.21];
      tube(kit, 'trunk', line.map(([x, y]) => [x * r, y * r, z]), 0.11, { lit: `rib.${i % 4}` });
      kit.box('marble', [0.08, 0.02, 0.34], [0, 0.05, z]);
    }
  });
}

/** What remains of a colonnade around a fountain. */
function ruins(kit) {
  kit.post('marble', [2.18, 0.12], [0, 0, 0], { sides: 12 });
  kit.post('pool', [1.38, 0.03], [0, 0.12, 0], { sides: 12, lit: 'deepend' });
  kit.mesh('foam', RIPPLES, [0, 0.16, 0], { lit: 'bluish.0' });
  for (let i = -2; i <= 2; i++) {
    const a = FRONT + Math.PI + i * TAU / 8;
    kit.group({ at: spot(a, 1.78, 0.12), turn: -a }, () => column(kit));
  }
}

/** The town puts what is wild anywhere, and turns it. This leads back to the middle of the block, in line with its streets. */
function middle(kit) {
  kit.box('dark', [1, 1, 1]);
  const { matrix } = kit.drawing.pieces.pop();
  const [cos, sin, x, z] = [matrix[0], matrix[2], matrix[12], matrix[14]];
  return { at: [-x * cos - z * sin, 0, x * sin - z * cos], turn: Math.atan2(sin, cos) };
}

/** @param {number} room about 1 for whatever is small, 2.4 for the middle of an empty block */
export function wild(kit, room) {
  if (room > 1.5) {
    const [place, kind] = [middle(kit), kit.random()];
    kit.group(place, () => {
      if (kind >= 0.8) return pool(kit);
      if (kind >= 0.65) return ruins(kit);
      if (kind >= 0.5) return tunnel(kit);
      const [ground, across, along] = kit.pick(HILLS);
      kit.mesh(kind < 0.25 ? 'hill.0' : 'hill.1', ground, [0, 0.005, 0]);
      kit.mesh('across.0', across, [0, 0, 0], { lit: 'rib.2' });
      kit.mesh('back.0', along, [0, 0, 0], { lit: 'rib.3' });
    });
    return;
  }
  const kind = kit.random();
  if (kind < 0.5) palm(kit, kit.random(2.1, 3.3));
  else if (kind < 0.64) {
    palm(kit, kit.random(2.5, 3.2), 0.24);
    palm(kit, kit.random(1.6, 2), -0.26);
  } else if (kind < 0.8) kit.group({ scale: kit.random(0.6, 0.9) }, () => leaves(kit, AGAVE));
  else if (kind < 0.88) kit.group({ turn: middle(kit).turn + FRONT }, () => cactus(kit));
  else if (kind < 0.94) column(kit);
  else for (const [x, z, turn] of [[0, 0, 0.4], [0.5, 0.36, -0.7], [-0.36, 0.5, 1.6]]) kit.group({ at: [x, 0, z], turn }, () => flamingo(kit));
}
