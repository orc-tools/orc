// What the runs live in, and how each house grows from its plan.
import { drawPlanLines as draft } from '/js/townlet-draft.js';
import { chain, FRONT, hose, limb, scallop, spot, starfish, TAU, TURN } from './cast.js';
import { brain, staghorn, table } from './reef.js';

/** What a window looks like. It burns by day as well when someone is at work. */
const lit = on => (on ? ['light', { glow: 0.92 }] : ['glass', {}]);

/** A round window in a brass rim. It faces +z. */
function porthole(kit, at, size, on, turn = 0) {
  const [glass, look] = lit(on);
  kit.group({ at, turn }, () => {
    kit.post('brass', [size * 1.5, 0.09, size * 1.22], [0, 0, -0.03], { tilt: TURN, sides: 9 });
    kit.post(glass, [size, 0.04], [0, 0, 0.05], { tilt: TURN, sides: 9, ...look });
    kit.bar('brass', [0, -size, 0.09], [0, size, 0.09], size * 0.2);
  });
}

/** A round door with a wheel on it, the way it is on a ship. It stands on `at` and faces +z. */
function hatch(kit, [x, y, z], size, on, turn = 0) {
  const [glass, look] = lit(on);
  kit.group({ at: [x, y + size, z], turn }, () => {
    kit.post('brass', [size * 1.3, 0.1, size * 1.14], [0, 0, -0.04], { tilt: TURN, sides: 11 });
    kit.post('door', [size, 0.08], [0, 0, 0.04], { tilt: TURN, sides: 11 });
    kit.post(glass, [size * 0.44, 0.04], [0, size * 0.34, 0.1], { tilt: TURN, sides: 8, ...look });
    for (const lean of [0, TURN]) kit.box('brass', [size * 0.6, size * 0.12, 0.06], [0, -size * 0.36, 0.13], { lean });
  });
}

/** Somebody inside is breathing. */
const bubbles = (kit, at, { size = 0.1, height = 3.4, count = 6 } = {}) => kit.smoke('bubble', at, { size, height, count, speed: 0.13, glow: 0.7 });

// ── The shell ────────────────────────────────────────────────────────────────────────────────────

/** How wide and how tall every turn of the shell is, from the ground up. */
const TURNS = [[1.7, 1.5], [1.38, 1.24], [1.08, 1.04], [0.82, 0.86], [0.6, 0.7]];
/** How far up every turn starts, and where the last one ends. */
const STARTS = TURNS.reduce((all, [, tall]) => [...all, all[all.length - 1] + tall * 0.95], [0.04]);

function shell(kit, level, busy) {
  kit.group({ turn: FRONT }, () => {
    TURNS.slice(0, level).forEach(([wide, tall], i) => {
      const next = TURNS[i + 1]?.[0] ?? 0.42;
      kit.group({ at: [0, STARTS[i], 0], lean: -0.1 }, () => {
        kit.spun('wall', [[wide * 0.86, 0], [wide, tall * 0.24], [wide * 1.02, tall * 0.48], [wide * 0.9, tall * 0.8], [next * 0.88, tall * 1.06]], [0, 0, 0], { sides: 12 });
        kit.spun('roof', [[wide * 0.98, 0], [wide * 1.08, tall * 0.13], [wide * 0.92, tall * 0.28]], [0, tall * 0.46, 0], { sides: 12 });
        for (let k = 0; k < 8; k++) {
          const angle = 0.1 + (k / 7) * (Math.PI - 0.2);
          kit.cone('cream', [wide * 0.1, wide * 0.36], spot(angle, wide * 0.98, tall * 0.56), { sides: 5, turn: TURN - angle, tilt: 1.05 });
        }
      });
      for (const angle of [[0.52], [0.72, 1.4, 2.08], [0.9, 1.7], [0.75, 1.55], [1.15]][i]) porthole(kit, spot(angle, wide * 0.99, STARTS[i] + tall * 0.25), 0.18 - i * 0.012, busy, TURN - angle);
    });
    // Its mouth, with a door in it.
    kit.group({ at: [-0.12, 0, 1.36], turn: -0.08 }, () => {
      kit.post('pink', [0.9, 0.38, 0.76], [0, 0.6, 0], { tilt: TURN, sides: 13 });
      kit.post('cream', [0.68, 0.05], [0, 0.6, 0.37], { tilt: TURN, sides: 13 });
      hatch(kit, [0, 0.06, 0.44], 0.5, busy);
      kit.box('stone', [1.2, 0.09, 0.5], [0, 0, 0.62], { round: 0.03 });
    });
    // The top of it, and a pearl to finish with.
    const top = STARTS[level];
    kit.spun('wall', [[0.46 + (5 - level) * 0.05, 0], [0.34, 0.26], [0.13, 0.62], [0, 0.7]], [(level - 1) * 0.02, top - 0.06, 0], { sides: 10, shade: 1.06 });
    kit.ball('pearl', 0.19, [0.02, top + 0.74, 0], { detail: 1, lit: 'gleam' });
    if (level >= 3) {
      // A smaller one next door.
      kit.group({ at: [1.72, 0, 0.62], turn: 0.4 }, () => {
        kit.spun('wall', [[0.44, 0], [0.56, 0.22], [0.5, 0.52], [0.24, 0.66]], [0, 0, 0], { sides: 11 });
        kit.spun('roof', [[0.54, 0], [0.59, 0.08], [0.5, 0.17]], [0, 0.32, 0], { sides: 11 });
        kit.spun('wall', [[0.32, 0], [0.36, 0.14], [0.13, 0.42], [0, 0.72]], [0, 0.62, 0], { sides: 10, lean: -0.12 });
        porthole(kit, [0, 0.3, 0.55], 0.17, busy);
      });
    }
    if (level >= 4) {
      // A shell to stand on and look around.
      kit.group({ at: [-0.34, STARTS[2] - 0.12, 0.96], turn: -0.2, tilt: -0.24 }, () => scallop(kit, 'pink', 0.86, { ribs: 7, spread: 2.5, thick: 0.1 }));
      hatch(kit, spot(1.9, 1.04, STARTS[2] - 0.02), 0.26, busy, TURN - 1.9);
    }
    if (level >= 5) {
      for (const [x, z, size] of [[-1.5, 0.9, 0.8], [-1.85, 0.2, 0.62]]) kit.group({ at: [x, 0, z] }, () => staghorn(kit, 'lime', size));
      kit.light('gleam', 2.6, [0, top + 0.6, 0], { strength: 0.5, halo: 1.5, day: 0.1 });
    }
    if (busy) bubbles(kit, [0.5, STARTS[level] - 0.3, 0.4]);
  });
}

// ── The tables ───────────────────────────────────────────────────────────────────────────────────

/** Every table: how far it reaches, how high it stands and where. */
const TABLES = [[1.92, 1.86, [0.12, 0.2]], [1.56, 3.16, [-0.22, 0.12]], [1.26, 4.28, [0.2, -0.12]], [0.96, 5.2, [-0.12, 0.08]]];

function tables(kit, level, busy) {
  const rooms = Math.min(4, level);
  for (let i = 0; i < rooms; i++) {
    const [reach, tall, [x, z]] = TABLES[i];
    const floor = i ? TABLES[i - 1][1] + 0.1 : 0;
    const wide = [1.16, 0.86, 0.68, 0.5][i];
    const high = tall - floor;
    kit.group({ at: [x * 0.6, floor, z * 0.6] }, () => {
      kit.spun('wall', [[wide * 0.94, 0], [wide, high * 0.3], [wide * 0.94, high * 0.62], [wide * 0.6, high]], [0, 0, 0], { sides: 11 });
      if (i === 0) hatch(kit, spot(FRONT, wide * 0.97, 0.06), 0.42, busy, FRONT);
      for (const angle of i ? [0.36, 1.24] : [-0.18, 1.72]) porthole(kit, spot(angle, wide * 0.98, high * (i ? 0.33 : 0.36)), i ? 0.18 : 0.2, busy, TURN - angle);
    });
    kit.group({ at: [x, tall - Math.min(0.7, high * 0.6), z] }, () => table(kit, 'roof', reach, Math.min(0.7, high * 0.6)));
  }
  const [reach, tall, [x, z]] = TABLES[rooms - 1];
  kit.group({ at: [x, tall + 0.12, z] }, () => {
    // What grows on the highest one says how far it got.
    staghorn(kit, 'lime', level >= 5 ? 1.35 : 0.5 + level * 0.1);
    if (level < 5) return;
    for (const angle of [0.1, 1.5]) kit.group({ at: spot(angle, reach * 0.6) }, () => brain(kit, 'magenta', 0.24));
    kit.ball('pearl', 0.2, [0, 1.16, 0], { lit: 'gleam' });
    kit.light('gleam', 2.6, [0, 1.2, 0], { strength: 0.5, halo: 1.6, day: 0.1 });
  });
  if (level >= 2) starfish(kit, 'amber', 0.34, [1.2, 2.04, 1.1], { turn: 0.5 });
  if (level >= 3) kit.group({ at: [1.72, 0, 1.12] }, () => brain(kit, 'teal', 0.42));
  if (level >= 4) kit.group({ at: [-0.9, 3.26, 0.86] }, () => staghorn(kit, 'red', 0.5));
  if (busy) bubbles(kit, [1, TABLES[rooms - 1][1], 0.8]);
}

// ── The helmet ───────────────────────────────────────────────────────────────────────────────────

/** Every bottle: where it stands, and how wide and how tall it is. */
const BOTTLES = [[1.12, -0.86, 0.52, 3], [-1.12, -0.86, 0.54, 4], [0, -1.32, 0.62, 5]];

function helmet(kit, level, busy) {
  kit.group({ turn: FRONT }, () => {
    BOTTLES.slice(0, level - 1).forEach(([x, z, wide, tall], i) => {
      kit.group({ at: [x, 0, z] }, () => {
        kit.post('roof', [wide, tall, wide], [0, 0, 0], { sides: 12 });
        kit.dome('roof', [wide, wide * 0.8], [0, tall, 0], { sides: 12, shade: 1.06 });
        for (const y of [0.1, tall * 0.62, tall - 0.16]) kit.post('brass', [wide * 1.07, 0.13], [0, y, 0], { sides: 12 });
        kit.post('brass', [0.12, 0.34], [0, tall + wide * 0.7, 0], { sides: 6 });
        kit.post('brass', [0.22, 0.09], [0, tall + wide * 0.7 + 0.24, 0], { sides: 8, shade: 1.1 });
        for (let y = tall - 0.72; y > 1.9; y -= 0.95) porthole(kit, [Math.sign(x) * 0.16, y, wide * 0.98], 0.2, busy, Math.sign(x) * 0.3);
      });
      // The air it gives, through a hose.
      if (x) hose(kit, 'rubber', [[x * 1.1, tall * 0.66, z + wide * 0.8], [x * 1.62, tall * 0.56, z + 1], [x * 1.56, 1.5, 0.3], [x * 0.94, 1.24, 0.3]], 0.1, 6);
    });
    kit.spun('copper', [[1.66, 0], [1.72, 0.16], [1.5, 0.42], [1.16, 0.62], [1.1, 0.8]], [0, 0, 0], { sides: 14 });
    for (let i = 0; i < 9; i++) kit.ball('brass', 0.1, spot((i / 8) * Math.PI, 1.6, 0.34), { detail: 0 });
    kit.ball('copper', [1.26, 1.24, 1.22], [0, 1.72, 0], { detail: 2, smooth: true, shade: 1.05 });
    kit.post('brass', [1.2, 0.14], [0, 0.72, 0], { sides: 16 });
    // One large eye to the front, with bars before it, and a small one on each side.
    const [glass, look] = lit(busy);
    kit.group({ at: [0, 1.72, 1.02], tilt: -0.12 }, () => {
      kit.post('brass', [0.84, 0.24, 0.76], [0, 0, 0], { tilt: TURN, sides: 14 });
      kit.post(glass, [0.58, 0.04], [0, 0, 0.23], { tilt: TURN, sides: 14, ...look });
      for (const at of [-0.22, 0.22]) {
        kit.bar('brass', [-0.62, at, 0.32], [0.62, at, 0.32], 0.09);
        kit.bar('brass', [at, -0.62, 0.32], [at, 0.62, 0.32], 0.09);
      }
      for (let i = 0; i < 8; i++) kit.ball('gold', 0.06, [Math.cos((i / 8) * TAU + 0.4) * 0.68, Math.sin((i / 8) * TAU + 0.4) * 0.68, 0.24], { detail: 0 });
    });
    for (const side of [-1, 1]) porthole(kit, [side * 1.02, 1.84, 0.74], 0.27, busy, side * 0.94);
    kit.post('brass', [0.34, 0.2], [0, 2.86, 0], { sides: 9 });
    chain(kit, 'brass', [[[-0.26, 2.98, 0], 0.07], [[-0.18, 3.24, 0], 0.07], [[0.18, 3.24, 0], 0.07], [[0.26, 2.98, 0], 0.07]]);
    hatch(kit, [0, 0.02, 1.52], 0.36, busy);
    starfish(kit, 'amber', 0.3, [-0.72, 2.5, 0.62], { tilt: 0.7, lean: 0.4 });
    for (const [x, z, color, size] of [[-1.62, 0.66, 'magenta', 0.3], [1.6, 0.72, 'teal', 0.34]]) kit.group({ at: [x, 0, z] }, () => brain(kit, color, size));
    if (level >= 5) {
      // The lookout at the very top.
      kit.group({ at: [0, 5.86, -1.32] }, () => {
        kit.post('brass', [0.3, 0.1, 0.62], [0, -0.12, 0], { sides: 10 });
        kit.post('light', [0.3, 0.4], [0, 0, 0], { sides: 8, glow: busy ? 1 : 0.3 });
        for (let i = 0; i < 4; i++) kit.bar('brass', spot(i * TURN + 0.2, 0.34), spot(i * TURN + 0.2, 0.34, 0.42), 0.06);
        kit.dome('copper', [0.46, 0.3], [0, 0.4, 0], { sides: 10 });
      });
      kit.light('light', 3.4, [0, 6.1, -1], { strength: 0.7, halo: 1.7, day: 0.12 });
    }
    if (busy) bubbles(kit, [0.62, 2.7, 0.2]);
  });
}

// ── The bell house ───────────────────────────────────────────────────────────────────────────────

/** A moon jelly for a roof. Each new storey lifts the bell and trails longer ribbons below it. */
function bell(kit, level, busy) {
  const color = kit.pick(['moon', 'bloom', 'lilac']);
  const rim = 1.44 + level * 0.65;
  kit.group({ turn: FRONT }, () => {
    kit.spun('wall', [[1.1, 0], [0.86, 0.6], [0.7, rim - 0.6], [1.24, rim]], [0, 0, 0], { sides: 11 });
    hatch(kit, [0, 0.06, 0.94], 0.45, busy);
    for (let i = 0; i < level; i++) {
      const y = 1.26 + i * 0.65;
      kit.post('brass', [0.91, 0.08], [0, y - 0.28, 0], { sides: 12 });
      for (const x of [-0.44, 0.44]) porthole(kit, [x, y, 0.66], 0.16, busy, x);
    }
    kit.dome(color, [1.92, 1.44], [0, rim, 0], { sides: 16, detail: 5, smooth: true, glow: 0.35 });
    kit.post('pearl', [1.98, 0.13, 1.94], [0, rim - 0.08, 0], { sides: 16, glow: 0.55 });
    // Four petals seen through the top and a scalloped skirt.
    for (let i = 0; i < 4; i++) {
      const angle = FRONT + i * TURN;
      kit.ball('pearl', [0.41, 0.09, 0.24], spot(angle, 0.62, rim + 1.34), { turn: -angle, lean: -0.26, glow: 0.58 });
    }
    for (let i = 0; i < 12; i++) {
      const angle = i * TAU / 12;
      kit.ball(color, [0.32, 0.29, 0.56], spot(angle, 1.79, rim - 0.1), { turn: -angle, detail: 0, glow: 0.56 });
      kit.ball('pearl', i % 2 ? 0.09 : 0.15, spot(angle, 1.68, rim + 0.68), { detail: 0, glow: 0.68 });
      if (i === 3) continue; // Leave the doorway clear.
      const end = rim * (0.14 + (i % 3) * 0.18);
      const tip = spot(angle - 0.12, 1.82, end);
      const knee = spot(angle + 0.12, 1.44, (rim + end) / 2);
      limb(kit, color, spot(angle, 1.78, rim), knee, [0.14, 0.08], { sides: 4, glow: 0.48 });
      limb(kit, color, knee, tip, [0.08, 0.04], { sides: 4, glow: 0.48 });
      kit.ball('pearl', [0.1, 0.16, 0.1], tip, { detail: 0, glow: 0.72 });
    }
    if (busy) bubbles(kit, [-1, rim + 1, 0]);
  });
}

// ── The nautilus ─────────────────────────────────────────────────────────────────────────────────

// From the mouth to the heart of the spiral. The ribs get closer and narrower together.
const whorl = Array.from({ length: 29 }, (_, i) => {
  const angle = i * 0.39 - 0.88;
  const radius = 1.52 * 0.92 ** i;
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle), angle, radius };
});

function nautilus(kit, level, busy) {
  const size = 0.78 + level * 0.085;
  const stripe = kit.pick(['copper', 'pink', 'teal']);
  kit.group({ turn: FRONT, scale: size }, () => {
    kit.dome('cream', [1.36, 1.14], [0, 0, -0.12], { sides: 12 });
    kit.post(stripe, [1.36, 0.2, 1.31], [0, 0.12, -0.12], { sides: 12 });
    porthole(kit, [-0.52, 0.58, 0.9], 0.2, busy, -0.44);
    kit.group({ at: [-0.42, 1.98, -0.22], tilt: -0.44 }, () => {
      whorl.forEach(({ x, y, angle, radius }, i) => {
        kit.ball(i % 3 === 1 ? stripe : 'wall', [radius * 0.7, radius * 0.44, radius * 0.86], [x, y, 0], { lean: angle, detail: i < 13 ? 1 : 0, smooth: true });
      });
      for (let i = 1; i <= level; i++) {
        const { x, y, radius } = whorl[i * 2];
        porthole(kit, [x, y, radius * 0.8], radius * 0.2, busy);
      }
      kit.ball('pearl', 0.16, [0, 0, 0.12], { glow: 0.62 });
    });
    kit.group({ at: [0.56, 0, 1.16], turn: 0.15 }, () => {
      kit.post('cream', [0.85, 0.3, 0.9], [0, 0.86, 0], { tilt: TURN, sides: 13 });
      hatch(kit, [0, 0.24, 0.28], 0.6, busy);
      kit.box('stone', [1.2, 0.23, 0.54], [0, 0, 0.5], { round: 0.06 });
    });
    kit.group({ at: [-1.25, 0, 0.88], turn: -0.6 }, () => scallop(kit, stripe, 1.1, { ribs: 5, detail: 0 }));
    if (busy) bubbles(kit, [0.78, 2.55, 0.16]);
  });
}

// ── The submarine ────────────────────────────────────────────────────────────────────────────────

/** A grounded research boat. Its observation decks grow up around the periscope. */
function submarine(kit, level, busy) {
  const paint = kit.pick(['fish.0', 'fish.1', 'teal']);
  kit.group({ turn: FRONT - 0.36 }, () => {
    for (const x of [-1.12, 0.98]) kit.box('beam', [0.34, 0.54, 1.72], [x, 0, 0], { round: 0.08 });
    kit.spun(paint, [[0.22, 0], [0.82, 0.7], [1, 1.14], [1, 3.06], [0.88, 3.52], [0.56, 3.9], [0, 4.06]], [-2.04, 1.22, 0], { lean: -TURN, sides: 14 });
    for (const x of [-0.88, 1]) kit.post('brass', [1.04, 0.14], [x, 1.22, 0], { lean: -TURN, sides: 14 });
    for (const x of [-0.48, 0.48]) porthole(kit, [x, 1.29, 0.98], 0.27, busy);
    hatch(kit, [1.43, 0.78, 0.73], 0.41, busy, 0.65);
    // Tail fin and three blades on a common axle.
    kit.slab('copper', [[-2.12, 0], [-1.3, 0], [-1.88, 0.86], [-2.12, 0.86]], 0.16, [0, 1.56, 0.08], { tilt: -TURN });
    kit.post('iron', [0.14, 0.52], [-2.36, 1.22, 0], { lean: -TURN });
    for (let i = 0; i < 3; i++) {
      const angle = i * TAU / 3;
      kit.ball('brass', [0.1, 0.47, 0.19], [-2.28, 1.22 + 0.35 * Math.cos(angle), 0.35 * Math.sin(angle)], { tilt: angle, detail: 0 });
    }
    const top = 2.04 + level * 0.56;
    for (let i = 0; i < level; i++) {
      const y = 2.04 + i * 0.56;
      const wide = 0.82 - i * 0.07;
      kit.post(paint, [wide, 0.58, wide - 0.05], [0.2, y, 0], { sides: 10 });
      kit.post('iron', [wide + 0.04, 0.09], [0.2, y + 0.48, 0], { sides: 10 });
      for (const angle of [0.42, 1.38]) porthole(kit, [0.2 + wide * Math.cos(angle), y + 0.26, wide * Math.sin(angle)], 0.14, busy, TURN - angle);
    }
    chain(kit, 'brass', [[[0.2, top, 0], 0.16], [[0.2, top + 0.68, 0], 0.16], [[0.4, top + 0.88, 0], 0.16], [[0.8, top + 0.88, 0], 0.16]]);
    kit.post('iron', [0.22, 0.32, 0.29], [0.7, top + 0.88, 0], { lean: -TURN, sides: 9 });
    kit.post('moon', [0.21, 0.04], [1.02, top + 0.88, 0], { lean: -TURN, sides: 9, glow: 0.55 });
    if (busy) bubbles(kit, [-1.95, 1.58, 0.15]);
  });
}

/** The kinds of hall. Each gets something new at every level. */
export const halls = [shell, tables, helmet, bell, nautilus, submarine];

// ── The same houses as plans ─────────────────────────────────────────────────────────────────────

const round = (radius, y, [x, z] = [0, 0], from = 0, to = TAU, steps = 16) => (
  Array.from({ length: steps + 1 }, (_, i) => spot(from + (i / steps) * (to - from), radius, y).map((v, k) => v + [x, 0, z][k])));

export const plans = [
  kit => {
    kit.ghost('planning', () => TURNS.slice(0, 4).forEach(([wide, tall], i) => kit.post('wall', [wide, tall * 0.95, TURNS[i + 1][0]], [0, STARTS[i], 0], { sides: 9 })));
    // One line that winds all the way up.
    kit.group({ turn: FRONT }, () => {
      const wind = Array.from({ length: 61 }, (_, i) => {
        const [turn, share] = [Math.floor(i / 15), (i % 15) / 15];
        const wide = i === 60 ? 0.6 : TURNS[turn][0] + (TURNS[turn + 1][0] - TURNS[turn][0]) * share;
        const y = i === 60 ? STARTS[4] : STARTS[turn] + (STARTS[turn + 1] - STARTS[turn]) * share;
        return spot(-(i / 15) * TAU, wide, y + 0.04);
      });
      draft(kit, wind, [[0.6, STARTS[4], 0], [0, STARTS[4] + 0.8, 0], [-0.4, STARTS[4], 0.3]]);
      draft(kit, Array.from({ length: 11 }, (_, i) => [0.1 + Math.cos((i / 10) * Math.PI) * 0.5, Math.sin((i / 10) * Math.PI) * 1.2, 1.72]));
    });
  },
  kit => {
    kit.ghost('planning', () => TABLES.slice(0, 3).forEach(([reach, tall, [x, z]], i) => {
      kit.post('wall', [[1.1, 0.8, 0.6][i], tall - (i ? TABLES[i - 1][1] : 0)], [x * 0.6, i ? TABLES[i - 1][1] : 0, z * 0.6], { sides: 8 });
      kit.post('wall', [reach, 0.12], [x, tall, z], { sides: 10 });
    }));
    for (const [i, [reach, tall, at]] of TABLES.slice(0, 3).entries()) {
      draft(kit, round(reach, tall + 0.06, at));
      const [wide, floor] = [[1.1, 0.8, 0.6][i], i ? TABLES[i - 1][1] : 0];
      for (const angle of [FRONT - TURN, FRONT + TURN]) draft(kit, [spot(angle, wide, floor), spot(angle, wide, tall - 0.5), spot(angle, reach, tall)]);
    }
    draft(kit, round(1.1, 0.04));
  },
  kit => {
    kit.ghost('planning', () => kit.ball('wall', 1.24, [0, 1.72, 0], { detail: 1 }));
    kit.group({ turn: FRONT }, () => {
      draft(kit, round(1.7, 0.05), round(1.2, 0.72, [0, 0], -0.2, Math.PI + 0.2, 10));
      kit.group({ at: [0, 1.72, 0], tilt: TURN - 0.12 }, () => draft(kit, round(1.24, 0), round(0.62, 1.16)));
      for (const [x, z, wide, tall] of BOTTLES.slice(0, 2)) {
        draft(kit, round(wide, 0.05, [x, z]), round(wide, tall, [x, z]), [[x - wide, 0, z], [x - wide, tall, z], [x, tall + 0.5, z], [x + wide, tall, z], [x + wide, 0, z]]);
      }
    });
  },
  kit => {
    kit.ghost('planning', () => kit.dome('wall', [1.92, 1.44], [0, 3.4, 0], { sides: 12 }));
    draft(kit, round(1.94, 3.4), round(1, 0.1));
    for (let i = 0; i < 8; i++) {
      const angle = i * TAU / 8;
      draft(kit, [spot(angle, 1.8, 3.4), spot(angle + 0.1, 1.46, 2.2), spot(angle, 1.72, i % 2 ? 0.44 : 1.2)]);
    }
    kit.group({ at: [0, 3.4, 0], turn: FRONT, tilt: TURN, scale: [1, 1, 0.75] }, () => draft(kit, round(1.94, 0, [0, 0], Math.PI, TAU)));
  },
  kit => kit.group({ turn: FRONT }, () => {
    kit.group({ at: [-0.42, 1.98, -0.22], tilt: -0.44 }, () => {
      kit.ghost('planning', () => kit.ball('wall', [1.6, 1.6, 0.56], [0, 0, 0]));
      draft(kit, whorl.map(({ x, y }) => [x, y, 0.62]), whorl.slice(0, 15).map(({ x, y }) => [1.7 * x, 1.7 * y, 0]));
    });
    kit.group({ at: [0.56, 0.86, 1.45], tilt: TURN }, () => draft(kit, round(0.8, 0)));
  }),
  kit => kit.group({ turn: FRONT - 0.36 }, () => {
    kit.ghost('planning', () => kit.ball('wall', [2.1, 1, 1], [0, 1.22, 0]));
    kit.group({ at: [0, 1.22, 0], tilt: TURN, scale: [2, 1, 1] }, () => draft(kit, round(1.04, 0)));
    for (const x of [-0.48, 0.48]) kit.group({ at: [x, 1.29, 1], tilt: TURN }, () => draft(kit, round(0.36, 0, [0, 0], 0, TAU, 10)));
    draft(kit, round(0.74, 2.1, [0.2, 0]), round(0.64, 3.72, [0.2, 0]), [[0.2, 3.72, 0], [0.2, 4.6, 0], [1, 4.6, 0]]);
    for (const x of [-0.46, 0.86]) draft(kit, [[x, 2.1, 0], [x, 3.72, 0]]);
  }),
];
