// What the runs live in: a shell that winds up another turn at every level, a
// stack of table corals, and the helmet of a diver with its bottles of air.
import { drawPlanLines as draft } from '/js/townlet-draft.js';
import { chain, FRONT, hose, scallop, spot, starfish, TAU, TURN } from './cast.js';
import { brain, staghorn, table } from './reef.js';

/** What a window looks like. It burns by day as well when someone is at work. */
const lit = on => (on ? ['light', { glow: 0.92 }] : ['glass', {}]);

/** A round window in a brass rim. It faces +z. */
function porthole(kit, at, size, on, turn = 0) {
  const [glass, look] = lit(on);
  kit.group({ at, turn }, () => {
    kit.post('brass', [size * 1.38, 0.09], [0, 0, -0.03], { tilt: TURN, sides: 9 });
    kit.post(glass, [size, 0.04], [0, 0, 0.05], { tilt: TURN, sides: 9, ...look });
    kit.bar('brass', [0, -size, 0.09], [0, size, 0.09], size * 0.2);
  });
}

/** A round door with a wheel on it, the way it is on a ship. It stands on `at` and faces +z. */
function hatch(kit, [x, y, z], size, on, turn = 0) {
  const [glass, look] = lit(on);
  kit.group({ at: [x, y + size, z], turn }, () => {
    kit.post('brass', [size * 1.2, 0.1], [0, 0, -0.04], { tilt: TURN, sides: 11, shade: 0.9 });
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
    kit.ball('copper', [1.26, 1.24, 1.22], [0, 1.72, 0], { detail: 2, shade: 1.05 });
    kit.post('brass', [1.2, 0.14], [0, 0.72, 0], { sides: 16 });
    // One large eye to the front, with bars before it, and a small one on each side.
    const [glass, look] = lit(busy);
    kit.group({ at: [0, 1.72, 1.02], tilt: -0.12 }, () => {
      kit.post('brass', [0.76, 0.24], [0, 0, 0], { tilt: TURN, sides: 14 });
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

/** The kinds of hall. Each gets something new at every level. */
export const halls = [shell, tables, helmet];

// ── The same three as a plan ─────────────────────────────────────────────────────────────────────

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
];
