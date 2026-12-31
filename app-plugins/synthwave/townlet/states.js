// What tells the states of a run apart from across the room: a hologram for a
// plan, a crane of neon, a camera that misses nothing, a telephone that rings,
// a start with its lights on green, a chequered flag, and a tape that was eaten.
import { cassette, speaker } from './gear.js';
import { band, block, both, facets, flat, FRONT, lines, plate, spot, STREET, strip, TAU, tube, TURN } from './neon.js';
import { car, receiver } from './street.js';

// ── Around the block ─────────────────────────────────────────────────────────────────────────────

const KERB = band(0.04, 0.16);
const EDGE = [...block(-0.08), block(-0.08)[0]].map(([x, z]) => [x, 0.02, z]);
/** The colour of every state that has none of its own name. Nobody pays for the light of a run that rests. */
const TINTS = {
  busy: 'working', merging: 'ready', planned: 'ready', reviewed: 'ready', finished: 'done',
  started: 'off', resting: 'off', paused: 'off', queued: 'off', gone: 'off',
};
const tint = state => TINTS[state] ?? state;

/** The neon around a block, in the colour of its state. It is drawn from the spot of the hall, a little behind the middle. */
export function rim(kit, state) {
  const color = tint(state);
  const look = color === 'off' ? {} : { glow: 1.1 };
  kit.group({ at: [0.8, 0, 0.8] }, () => {
    tube(kit, color, EDGE, 0.15, look);
    kit.mesh(color, KERB, [0, STREET + 0.05, 0], look);
  });
}

// ── A plan ───────────────────────────────────────────────────────────────────────────────────────

const PAD = [[1.9, 1.4], [1.4, 1.9], [-1.4, 1.9], [-1.9, 1.4], [-1.9, -1.4], [-1.4, -1.9], [1.4, -1.9], [1.9, -1.4]];
const RULES = lines(1.6, 0.8, 0.05);

/** What projects the plan of a hall, and the computer that thought of it. Both wait in the dark while a run is queued. */
export function site(kit, { state }) {
  const on = state === 'planning';
  const [color, look] = on ? ['planning', { glow: 1 }] : ['off', {}];
  rim(kit, state);
  kit.slab('jet', PAD, 0.1);
  RULES.forEach((rule, i) => kit.mesh(color, rule, [0, 0.112 + i * 0.002, 0], look));
  tube(kit, color, [...PAD, PAD[0]].map(([x, z]) => [x, 0.1, z]), 0.09, look);
  kit.post('metal', [0.66, 0.2, 0.52], [0, 0.1, 0], { sides: 12 });
  kit.post(on ? 'planning' : 'glass', [0.42, 0.05], [0, 0.3, 0], { sides: 12, ...look });
  kit.group({ at: [2.1, 0, 2.1], turn: FRONT }, () => {
    kit.box('case', [1.5, 0.08, 0.86], [0, 0.6, 0]);
    both(side => kit.box('case', [0.08, 0.6, 0.76], [side * 0.68, 0, 0], { shade: 0.86 }));
    kit.box('ivory', [0.96, 0.14, 0.6], [-0.1, 0.68, -0.08]);
    kit.box('ivory', [0.84, 0.7, 0.58], [-0.1, 0.84, -0.1], { round: 0.05 });
    kit.box(on ? 'planning' : 'glass', [0.66, 0.5, 0.05], [-0.1, 0.94, 0.18], look);
    tube(kit, 'jet', [[-0.32, 1.04, 0.22], [0.12, 1.04, 0.22], [-0.1, 1.36, 0.22], [-0.32, 1.04, 0.22]], 0.05, {});
    kit.box('ivory', [0.76, 0.05, 0.24], [-0.1, 0.68, 0.34], { shade: 0.9 });
    kit.box('pink', [0.2, 0.03, 0.2], [0.54, 0.68, 0.2], { turn: 0.3 });
  });
  if (!on) return;
  kit.ray('planning', [5.2, 4.6], [0, 0.34, 0], { tilt: 0.001 - TURN, strength: 0.75, day: 0.6 });
  kit.light('planning', 4.6, [0, 1, 0], { strength: 0.5, day: 0 });
  kit.light('planning', 2.2, [2.5, 1, 2.5], { strength: 0.6, halo: 1.1, day: 0 });
}

// ── At work ──────────────────────────────────────────────────────────────────────────────────────

/** How high the hall reaches at each level, without what stands on its roof. */
const TOPS = [1.8, 2.8, 3.7, 4.7, 5.6];

/** A case for whatever goes on the road. */
function flightCase(kit, [w, h, d], at, turn) {
  kit.group({ at, turn }, () => {
    kit.box('jet', [w, h, d]);
    for (const y of [0.02, h - 0.03]) tube(kit, 'chrome', [[-w / 2, y, d / 2], [w / 2, y, d / 2], [w / 2, y, -d / 2]], 0.05, {});
    for (const [x, z] of [[-1, 1], [1, 1], [1, -1]]) kit.bar('chrome', [x * w / 2, 0, z * d / 2], [x * w / 2, h, z * d / 2], 0.05);
  });
}

/** A crane drawn in neon hangs the next speaker, and the road crew has put up its stage. */
export function works(kit, { level, state }) {
  const [color, top] = [tint(state), TOPS[level - 1]];
  const decks = Math.min(3, Math.round(top / 1.1));
  for (const x of [-1.7, -0.35, 1]) {
    for (const z of [2.12, 2.64]) kit.bar('metal', [x, 0, z], [x, decks * 1.05 + 0.4, z], 0.075);
  }
  for (let i = 1; i <= decks; i++) {
    const y = i * 1.05 - 0.12;
    kit.box('case', [2.95, 0.08, 0.62], [-0.35, y, 2.38]);
    tube(kit, color, [[-1.84, y + 0.03, 2.7], [1.14, y + 0.03, 2.7], [1.14, y + 0.03, 2.06]], 0.06);
    kit.bar('metal', [-1.7, y + 0.5, 2.66], [1, y + 0.5, 2.66], 0.05);
    kit.bar('metal', [i % 2 ? -1.7 : 1, y - 0.92, 2.66], [-0.35, y, 2.66], 0.05);
  }
  kit.group({ at: [2.5, 0, -1.95] }, () => {
    // Tall enough for what hangs from it to clear every roof, and the arm every sign.
    const [tall, half] = [top + 2.3, 0.23];
    kit.box('jet', [1.1, 0.34, 1.1], [0, 0, 0], { round: 0.06 });
    tube(kit, color, [[-0.56, 0.3, 0.56], [0.56, 0.3, 0.56], [0.56, 0.3, -0.56]], 0.06);
    for (const [x, z] of [[-half, half], [half, half], [half, -half]]) kit.bar(color, [x, 0.3, z], [x, tall, z], 0.085, { glow: 1 });
    for (let i = 0, y = 0.36; y < tall - 0.4; y += 0.52, i++) {
      const [from, to] = i % 2 ? [half, -half] : [-half, half];
      kit.bar('metal', [from, y, half], [to, y + 0.52, half], 0.05);
      kit.bar('metal', [half, y, from], [half, y + 0.52, to], 0.05);
    }
    kit.moving({ at: [0, tall, 0] }, arm => {
      arm.box('jet', [0.66, 0.46, 0.7], [0, -0.06, 0]);
      arm.window([0.5, 0.24], [0, 0.06, 0.35]);
      tube(arm, color, [[0, 0.44, -1.35], [0, 0.44, 3.9], [0, 0.86, 3.2], [0, 0.86, -0.4], [0, 0.44, -1.35]], 0.08);
      for (let i = 0; i < 7; i++) arm.bar('metal', [0, i % 2 ? 0.84 : 0.46, i * 0.5 - 0.3], [0, i % 2 ? 0.46 : 0.84, i * 0.5 + 0.2], 0.045);
      arm.box('case', [0.62, 0.66, 0.56], [0, -0.26, -1.1]);
      arm.ball('tail', 0.09, [0, 0.94, 3.24], { detail: 0, glow: 1, blink: 0.35 });
      // What it brings: a speaker for the roof.
      arm.bar('metal', [0, 0.42, 2.8], [0, -0.62, 2.8], 0.045);
      both(side => arm.bar('metal', [0, -0.6, 2.8], [side * 0.36, -0.94, 2.8], 0.04));
      arm.group({ at: [0, -1.94, 2.8], turn: 1.6 }, () => {
        arm.box('wall', [0.9, 1, 0.74], [0, 0, 0], { round: 0.05 });
        for (const [y, radius] of [[0.32, 0.27], [0.79, 0.13]]) speaker(arm, radius, [0, y, 0.37], true);
      });
    }, (arm, t) => {
      // From the yard to the front of the roof, and back.
      arm.rotation.y = -0.2 + Math.sin(t * 0.16) * 0.45;
    });
  });
  flightCase(kit, [0.94, 0.56, 0.62], [2.3, 0, 2], 0.5);
  flightCase(kit, [0.62, 0.44, 0.52], [2.24, 0.56, 2.02], 0.9);
  kit.group({ at: [1.96, 0, 2.5], turn: 0.3, tilt: -0.3, scale: 0.62 }, () => cassette(kit, 'cyan'));
}

// ── In review ────────────────────────────────────────────────────────────────────────────────────

/** A camcorder on a tripod, whose light sweeps over whatever is in review. */
export function tower(kit, { level }) {
  const high = 2.5 + level * 0.36;
  for (let i = 0; i < 3; i++) {
    const [x, , z] = spot(FRONT + (i / 3) * TAU, 0.86);
    kit.bar('chrome', [0, high - 0.1, 0], [x, 0, z], 0.12, { sides: 5 });
    kit.bar('metal', [x * 0.5, high * 0.5, z * 0.5], [0, high * 0.36, 0], 0.06);
    kit.ball('jet', 0.12, [x, 0.06, z], { detail: 0 });
  }
  kit.post('jet', [0.24, 0.3], [0, high - 0.24, 0], { sides: 8 });
  kit.moving({ at: [0, high, 0], scale: 1.24 }, camera => {
    camera.box('case', [0.66, 0.78, 1.5], [0, 0.08, -0.2], { round: 0.06 });
    camera.box('jet', [0.68, 0.2, 1.52], [0, 0.32, -0.2]);
    tube(camera, 'reviewing', [[0.35, 0.42, 0.54], [0.35, 0.42, -0.94]], 0.06);
    tube(camera, 'reviewing', [[-0.35, 0.42, 0.54], [-0.35, 0.42, -0.94]], 0.06);
    // The door for the tape, on both of its sides.
    both(side => {
      camera.box('glass', [0.03, 0.26, 0.62], [side * 0.34, 0.54, -0.28], { lit: 'reviewing' });
      for (const z of [-0.44, -0.12]) camera.post('white', [0.08, 0.03], [side * (side < 0 ? 0.385 : 0.355), 0.67, z], { lean: -TURN, sides: 6 });
    });
    camera.post('jet', [0.36, 0.5, 0.42], [0, 0.46, 0.54], { tilt: TURN, sides: 12 });
    camera.post('reviewing', [0.32, 0.03], [0, 0.46, 1.03], { tilt: TURN, sides: 12, glow: 1 });
    camera.ring('chrome', [0.4, 0.09], [0, 0.46, 1.03], { tilt: TURN, sides: 12 });
    // The finder, the handle, and the light that says it is running.
    camera.box('jet', [0.26, 0.24, 0.62], [-0.46, 0.76, -0.1], { round: 0.03 });
    for (const z of [-0.7, 0.26]) camera.bar('jet', [0.08, 0.84, z], [0.08, 1.1, z], 0.09);
    camera.bar('jet', [0.08, 1.1, -0.76], [0.08, 1.1, 0.32], 0.12);
    camera.box('tail', [0.13, 0.13, 0.05], [0.22, 0.84, 0.46], { glow: 1, blink: 0.4 });
    camera.ray('reviewing', [5.4, 3], [0, 0.46, 1], { tilt: 0.6, strength: 1.1, day: 0.95 });
    camera.light('reviewing', 3.4, [0, 0, 1.6], { strength: 0.6, halo: 1.9, day: 0.3 });
  }, (camera, t) => {
    camera.rotation.y = -0.2 + Math.sin(t * 0.19) * 0.62;
  });
}

// ── Needs you ────────────────────────────────────────────────────────────────────────────────────

/** A telephone that rings until somebody picks it up. */
export function signal(kit) {
  kit.pulse('waiting', 3.4, [0, 0.1, 0]);
  kit.group({ turn: FRONT }, () => {
    kit.box('jet', [1.7, 0.16, 1.7], [0, 0, 0], { round: 0.05 });
    kit.box('waiting', [1.5, 0.06, 1.5], [0, 0.16, 0], { glow: 1 });
    // The booth: a frame around light.
    kit.box('waiting', [0.98, 2.1, 0.98], [0, 0.2, 0], { glow: 0.92 });
    both(x => both(z => kit.box('jet', [0.14, 2.2, 0.14], [x * 0.54, 0.18, z * 0.54])));
    for (const y of [0.2, 0.86, 1.5, 2.14]) kit.box('jet', [1.1, y > 2 ? 0.2 : 0.08, 1.1], [0, y, 0]);
    // The telephone inside, against the light.
    kit.box('jet', [0.42, 0.44, 0.06], [-0.1, 1.02, 0.5]);
    kit.box('jet', [0.1, 0.36, 0.06], [0.24, 1.06, 0.5]);
    kit.box('jet', [1.4, 0.34, 1.4], [0, 2.34, 0], { round: 0.05 });
    kit.box('white', [1.16, 0.2, 0.05], [0, 2.41, 0.7], { glow: 0.8 });
    kit.post('jet', [0.16, 0.5], [0, 2.68, 0], { sides: 7 });
    kit.moving({ at: [0, 3.62, 0], scale: 1.36 }, phone => receiver(phone, 'waiting', { glow: 1 }), (phone, t) => {
      // It rings for a moment, and waits for a moment.
      const rings = Math.max(0, Math.sin(t * 1.3));
      phone.rotation.z = 0.32 + Math.sin(t * 13) * 0.06 * rings;
      phone.position.y = rings * 0.12;
    });
    both(side => [1.76, 2.16].forEach((far, i) => {
      const arc = Array.from({ length: 5 }, (_, k) => [side * Math.cos((k / 4 - 0.5) * 1.1) * far, 3.6 + Math.sin((k / 4 - 0.5) * 1.1) * far, 0]);
      tube(kit, 'waiting', arc, 0.09, { glow: 1, blink: i ? 0.42 : 0.21 });
    }));
  });
  kit.ray('waiting', [8, 2.6], [0, 3.6, 0], { tilt: 0.001 - TURN, strength: 1.7, day: 0.75 });
  kit.light('waiting', 6.4, [0, 1.6, 0], { strength: 1.1, day: 0.4, flicker: 0.04 });
  kit.light('waiting', 3, [0, 2.2, 0], { strength: 0.42, halo: 4.8, day: 0.3 });
}

// ── Ready ────────────────────────────────────────────────────────────────────────────────────────

/** Letters as one line each, from 0 to 1 across and up. */
const GO = [
  [[1, 0.82], [0.8, 1], [0.2, 1], [0, 0.8], [0, 0.2], [0.2, 0], [0.8, 0], [1, 0.2], [1, 0.5], [0.56, 0.5]],
  [[0.2, 0], [0.8, 0], [1, 0.2], [1, 0.8], [0.8, 1], [0.2, 1], [0, 0.8], [0, 0.2], [0.2, 0]],
];

/** A start with its lights on green, and a car that has its engine running. */
export function bunting(kit) {
  kit.group({ at: [2.16, 0, 2.16], turn: FRONT }, () => {
    both(side => {
      kit.box('jet', [0.56, 0.12, 0.56], [side * 1.95, 0, 0]);
      kit.box('chrome', [0.2, 2.5, 0.2], [side * 1.95, 0.1, 0]);
      tube(kit, 'ready', [[side * 1.95, 0.14, 0.13], [side * 1.95, 2.5, 0.13]], 0.1);
      kit.ray('ready', [6.6, 1.5], [side * 1.95, 2.8, 0], { turn: -side * TURN, tilt: -1.16, strength: 0.7, day: 0.25 });
    });
    kit.box('jet', [4.3, 0.56, 0.3], [0, 2.36, 0], { round: 0.05 });
    tube(kit, 'ready', [[-2.15, 2.36, 0.16], [2.15, 2.36, 0.16], [2.15, 2.92, 0.16], [-2.15, 2.92, 0.16], [-2.15, 2.36, 0.16]], 0.07);
    for (let i = 0; i < 5; i++) kit.post('ready', [0.18, 0.08], [(i - 2) * 0.78, 2.64, 0.13], { tilt: TURN, sides: 10, glow: 1.2 });
    kit.box('jet', [2.5, 1.34, 0.12], [0, 2.92, 0], { round: 0.05 });
    GO.forEach((letter, i) => tube(kit, 'ready', letter.map(([x, y]) => [i * 1.1 - 0.95 + x * 0.8, 3.1 + y * 0.96, 0.11]), 0.13));
    kit.group({ at: [0, 0, 0.72], turn: TURN, scale: 1.04 }, () => car(kit, 'chrome', 'ready'));
    kit.smoke('smoke', [-1.5, 0.2, 0.6], { size: 0.12, height: 0.9, count: 3, speed: 0.3 });
    kit.light('ready', 4.2, [0, 1, 1], { strength: 0.75, halo: 0, day: 0.1 });
  });
}

// ── Merged ───────────────────────────────────────────────────────────────────────────────────────

/** The line that everybody wants to cross, one half of its squares. */
const FINISH = flat(Array.from({ length: 24 }, (_, i) => [((i % 12) - 5.5) * 0.34, (i > 11 ? 0.17 : -0.17), 0.34, 0.34]).filter((_, i) => (i + (i > 11)) % 2));

/** A chequered flag on the finish line, with a cup beside it. */
export function flag(kit) {
  kit.group({ at: [2.2, 0, 2.2], turn: FRONT }, () => {
    kit.box('jet', [4.2, 0.03, 0.72], [0, 0, 0.3]);
    kit.mesh('white', FINISH, [0, 0.035, 0.3], { lit: 'done' });
    kit.post('jet', [0.42, 0.18, 0.3], [-0.2, 0, 0], { sides: 9 });
    kit.bar('chrome', [-0.2, 0.1, 0], [-0.2, 4.9, 0], 0.13, { sides: 6 });
    kit.ball('gold', 0.17, [-0.2, 4.98, 0], { detail: 1, glow: 0.4 });
    // Every strip starts at the pole, so the cloth waves as one.
    const [columns, rows, wide, tall] = [4, 3, 2.1, 1.5];
    for (let row = 0; row < rows; row++) {
      for (let column = columns; column > 0; column--) {
        const lit = (row + column) % 2;
        kit.flag(lit ? 'done' : 'jet', [(wide * column) / columns, tall / rows], [-0.14, 3.24 + (tall * row) / rows, (columns - column) * 0.04], lit ? { glow: 0.8 } : {});
      }
    }
    kit.group({ at: [-1.24, 0, 0.1] }, () => {
      kit.post('jet', [0.42, 0.34], [0, 0, 0], { sides: 8 });
      kit.spun('gold', [[0.26, 0], [0.24, 0.08], [0.08, 0.2], [0.09, 0.36], [0.34, 0.6], [0.4, 1.02], [0.33, 1.02], [0, 0.7]], [0, 0.34, 0], { sides: 10, glow: 0.3 });
      both(side => tube(kit, 'gold', [[side * 0.34, 1.26, 0], [side * 0.62, 1.2, 0], [side * 0.56, 0.98, 0], [side * 0.3, 0.92, 0]], 0.08, { glow: 0.3 }));
    });
    kit.light('done', 3.6, [0, 1.6, 0.6], { strength: 0.6, day: 0 });
  });
}

// ── Failed ───────────────────────────────────────────────────────────────────────────────────────

/** Tape from one point to the next, in loops. It lies on the ground at its ends and rises in between. */
function tangle(points, loops) {
  const at = share => {
    const along = share * (points.length - 1);
    const [i, rest] = [Math.min(points.length - 2, Math.floor(along)), along - Math.min(points.length - 2, Math.floor(along))];
    const [from, to] = [points[i], points[i + 1]];
    const angle = share * loops * TAU;
    const wide = 0.42 + Math.sin(share * 9) * 0.16;
    return [from[0] + (to[0] - from[0]) * rest + Math.cos(angle) * wide, 0.09 + from[1] + (to[1] - from[1]) * rest + (1 - Math.cos(angle * 2 + 0.6)) * 0.12, from[2] + (to[2] - from[2]) * rest + Math.sin(angle) * wide];
  };
  const steps = loops * 12;
  return facets(Array.from({ length: steps }, (_, i) => strip(at(i / steps), at((i + 1) / steps), 0.13)).flat());
}
const TANGLE = tangle([[0.5, 0.9, 0.9], [1.1, 0, 1.6], [2.7, 0, 0.7], [1.9, 0, 2.6], [-0.4, 0, 2.5], [-1.7, 0, 2.2]], 9);

/** The machine ate the tape. Whatever is only being cleared looks the same, with its lights out. */
export function ruin(kit, { state, level }) {
  const failed = state === 'failed';
  const [broken, shines, blinks] = failed ? ['failed', { glow: 1 }, { glow: 1, blink: 0.4 }] : ['off', {}, {}];
  rim(kit, failed ? state : 'gone');
  kit.shade([5.4, 5], [0.2, 0.05, 0.2], 0.55);
  // The deck fell on its corner, and its door hangs open.
  kit.group({ at: [-0.3, 0, -0.4], turn: 0.22, scale: 0.86 + level * 0.04 }, () => {
    kit.group({ at: [0, 0.34, 0], lean: -0.2, tilt: 0.12 }, () => {
      kit.box('wall', [3, 1.24, 2.4], [0, 0, 0], { round: 0.07, shade: 0.86 });
      kit.box('dark', [2.7, 0.98, 0.06], [0, 0.13, 1.2]);
      kit.box('jet', [1.3, 0.72, 0.06], [-0.5, 0.26, 1.23]);
      for (const x of [-0.82, -0.2]) kit.post('metal', [0.15, 0.1], [x, 0.62, 1.24], { tilt: TURN, sides: 6 });
      kit.group({ at: [-0.5, 0.2, 1.3], tilt: 1.1 }, () => kit.box('glass', [1.3, 0.72, 0.06]));
      kit.box(broken, [0.62, 0.2, 0.05], [0.78, 0.74, 1.22], blinks);
      for (let i = 0; i < 3; i++) kit.box('metal', [0.17, 0.2, 0.12], [0.56 + i * 0.24, 0.3, 1.2], { lean: i === 1 ? 0.4 : 0 });
      kit.box('dark', [2.6, 0.05, 2], [0, 1.23, 0]);
      tube(kit, broken, [[-1.5, 0.04, 1.21], [-1.5, 1.24, 1.21], [1.5, 1.24, 1.21], [1.5, 1.24, -1.2]], 0.08, shines);
      // Its speaker has come loose.
      kit.group({ at: [1.5, 0.6, -0.2], turn: TURN }, () => {
        kit.post('jet', [0.46, 0.05], [0, 0, 0], { tilt: TURN, sides: 12 });
        kit.group({ at: [0.24, -0.3, 0.32], tilt: 0.7, lean: 0.4 }, () => speaker(kit, 0.42, [0, 0, 0], false, 'metal'));
        kit.bar('tail', [0, 0.1, 0.04], [0.2, -0.24, 0.3], 0.05);
      });
    });
    kit.group({ at: [-1.35, 0, 1.5], turn: 0.5, lean: 1.2 }, () => kit.box('case', [1.3, 0.8, 1.1], [0, 0, 0], { round: 0.06, shade: 0.8 }));
    // The tape, halfway out.
    kit.group({ at: [0.2, 1.2, 0.1], turn: 0.24, tilt: -0.3, lean: 0.36, scale: 1.7 }, () => cassette(kit, broken));
  });
  kit.mesh('ribbon', TANGLE);
  for (const [x, y, z] of [[1.36, 0.94, -0.1], [1.5, 0.7, 0.1]]) kit.ball('yellow', 0.06, [x, y, z], { detail: 0, glow: 1, blink: 1.1 });
  kit.smoke('smoke', [-0.4, 1.7, -0.6], { size: 0.24, height: 2.8, count: 5, speed: 0.12 });
  // Barriers, because nobody should go in there.
  for (const [x, z, turn] of [[2.55, 1.3, 1.02], [1.05, 2.75, 0.3]]) {
    kit.group({ at: [x, 0, z], turn }, () => {
      both(side => {
        kit.bar('white', [side * 0.72, 0, 0.24], [side * 0.72, 0.92, 0], 0.09);
        kit.bar('white', [side * 0.72, 0, -0.24], [side * 0.72, 0.92, 0], 0.09);
        kit.ball(broken, 0.13, [side * 0.72, 1.02, 0], { detail: 0, ...blinks });
      });
      for (const y of [0.36, 0.68]) {
        kit.box('white', [1.8, 0.22, 0.06], [0, y, 0.08]);
        for (let i = 0; i < 4; i++) plate(kit, broken, [[0, 0], [0.22, 0], [0.34, 0.22], [0.12, 0.22]], 0.04, [i * 0.44 - 0.84, y, 0.09], shines);
      }
    });
  }
  if (failed) kit.light('failed', 4.4, [1.8, 0.8, 2], { strength: 0.75, day: 0.08 });
}
