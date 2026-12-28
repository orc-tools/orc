// What stands next to a hall to say how the run is doing. The town is green, so
// the colour of a state stands out, and each has an outline of its own: dashes
// over a plotter, a crane that carries a cursor, a magnifying lamp, a question
// mark, a paper plane, a disk, or a cross over a wreck.
import { block, blocks, disc, dots, drum, floor, front, FRONT, halo, key, monitor, rim, sheet, SIGNS, spot, TAU, TURN, wire } from './craft.js';
import { tops } from './halls.js';
import { page } from './paper.js';
import { bug, floppy } from './things.js';

/** Where the outcome of a run stands: in front of its hall, and turned to the viewer. */
const OUTCOME = { at: [1.95, 0, 1.95], turn: FRONT };

// ── Planning ─────────────────────────────────────────────────────────────────────────────────────

/** A plotter that draws the plan, and a table with a light in it where everybody looks at it. */
export function site(kit, { busy }) {
  block(kit, 'roof', [4.2, 0.12, 3.8]);
  floor(kit, 'ground', [3.6, 3.4], [0, 0.13, 0]);
  wire(kit, 'planning', [-1.2, -0.4, 0.4, 1.2].flatMap(at => [[[at * 1.3, 0.14, -1.6], [at * 1.3, 0.14, 1.6]], [[-1.7, 0.14, at * 1.2], [1.7, 0.14, at * 1.2]]]), 0.025, { shade: 0.8 });
  for (const x of [-1.95, 1.95]) kit.box('wall', [0.16, 0.16, 3.7], [x, 0.12, 0]);
  kit.moving({ at: [0, 0.28, 0] }, arm => {
    for (const x of [-1.95, 1.95]) arm.box('wall', [0.3, 0.42, 0.42], [x, 0, 0]);
    block(arm, 'wall', [4.1, 0.2, 0.24], [0, 0.36, 0]);
    // The pen, in the colour that it draws in.
    arm.box('planning', [0.42, 0.5, 0.42], [0.6, 0.2, 0.06], { lit: 'planning' });
    arm.cone('planning', [0.1, 0.36], [0.6, 0.22, 0.06], { tilt: Math.PI, sides: 6, glow: 1 });
  }, (arm, t) => {
    arm.position.z = Math.sin(t * 0.32) * 1.5;
  });
  kit.group(OUTCOME, () => {
    for (const x of [-0.56, 0.56]) kit.box('roof', [0.12, 0.5, 0.7], [x, 0, 0]);
    block(kit, 'wall', [1.5, 0.14, 0.96], [0, 0.48, 0]);
    floor(kit, 'planning', [1.24, 0.72], [0, 0.63, 0], busy ? { glow: 0.8 } : {});
    wire(kit, 'tube', [rim([0, 0.64, 0], [0.8, 0.42])], 0.05);
    if (busy) kit.light('planning', 2.4, [0, 0.9, 0.3], { strength: 0.35, halo: 1, day: 0.05 });
  });
}

// ── Working ──────────────────────────────────────────────────────────────────────────────────────

/** The lines of a mast or an arm, square and `wide`, that runs up from the ground. */
function lattice(high, wide, step = wide * 1.7) {
  const w = wide / 2;
  const legs = [[-w, w], [w, w], [w, -w], [-w, -w]];
  const lines = legs.map(([x, z]) => [[x, 0, z], [x, high, z]]);
  const count = Math.max(1, Math.round(high / step));
  for (let i = 0; i < count; i++) {
    legs.forEach(([x, z], k) => {
      const [nx, nz] = legs[(k + 1) % 4];
      const [low, up] = [(i / count) * high, ((i + 1) / count) * high];
      lines.push(i % 2 ? [[x, low, z], [nx, up, nz]] : [[nx, low, nz], [x, up, z]]);
    });
  }
  return lines;
}

/** A crane that lowers the next cursor onto the roof, and what is still to be typed. */
export function works(kit, { level }) {
  const high = tops[level - 1] + 1.5;
  const shine = { lit: 'working' };
  kit.group({ at: [2.1, 0, -1.9], turn: FRONT }, () => {
    block(kit, 'roof', [1.1, 0.26, 1.1]);
    wire(kit, 'working', lattice(high, 0.46), 0.075, shine);
    kit.moving({ at: [0, high, 0] }, arm => {
      block(arm, 'wall', [0.7, 0.5, 0.6], [0, 0, 0]);
      arm.group({ at: [0.2, 0.62, 0], lean: TURN }, () => wire(arm, 'working', lattice(3.7, 0.34, 0.62), 0.065, shine));
      arm.group({ at: [0.1, 0.62, 0], lean: -TURN }, () => wire(arm, 'working', lattice(1.3, 0.34, 0.62), 0.065, shine));
      block(arm, 'roof', [0.5, 0.56, 0.6], [1.24, 0.2, 0]);
      wire(arm, 'working', [[[-3.3, 0.8, 0], [0, 1.5, 0], [1.3, 0.8, 0]], [[0, 0.7, 0], [0, 1.5, 0]], [[-2.8, 0.5, 0], [-2.8, -0.2, 0]]], 0.05, shine);
      block(arm, 'working', [0.56, 0.92, 0.56], [-2.8, -1.1, 0], { glow: 0.9 });
      arm.light('working', 2.4, [-2.8, -1.2, 0], { strength: 0.3, halo: 1.9, day: 0.3 });
    }, (arm, t) => {
      arm.rotation.y = -0.1 + Math.sin(t * 0.23) * 0.34;
      arm.position.y = Math.sin(t * 0.4) * 0.12;
    });
  });
  [[0, 0, 'brace'], [0.62, 0.1, 'unbrace'], [0.26, 0.62, 'hash'], [0.3, 0.05, 'dollar']].forEach(([x, z, sign], i) => {
    kit.group({ at: [2.05 + x, i > 2 ? 0.52 : 0, 1.9 + z], turn: i * 0.4 - 0.3 }, () => {
      block(kit, 'wall', [0.5, 0.5, 0.5]);
      for (const side of [0, 1]) kit.group({ turn: side * TURN }, () => dots(kit, 'working', SIGNS[sign], 0.32 / SIGNS[sign].length, [0, 0.09, 0.256], shine));
    });
  });
}

// ── In review ────────────────────────────────────────────────────────────────────────────────────

/** A magnifying lamp from a workbench, as tall as the hall. It swings from side to side, so that it misses nothing. */
export function tower(kit) {
  const shine = { lit: 'reviewing' };
  const ends = [[0, 0.2, 0], [0.62, 2.9, -0.1], [-1.05, 4.75, 0.7]];
  kit.group({ turn: FRONT }, () => {
    drum(kit, 'roof', [0.86, 0.26], [0, 0, 0], { sides: 16 });
    kit.moving({ at: [0, 0.2, 0] }, lamp => {
      const arms = ends.slice(1).map((to, i) => [ends[i], to]);
      for (const [from, to] of arms) for (const x of [-0.11, 0.11]) lamp.group({ at: [x, 0, 0] }, () => lamp.bar('reviewing', from, to, 0.11, shine));
      for (const at of ends) lamp.group({ at }, () => drum(lamp, 'wall', [0.24, 0.5], [0, 0, -0.25], { tilt: TURN, sides: 10 }));
      // The viewer looks straight through the glass.
      lamp.group({ at: [-1.95, 4.35, 1.35], tilt: -0.7 }, () => {
        lamp.bar('reviewing', [0.8, 0.3, -0.1], [1.25, 0.62, -0.4], 0.2, shine);
        lamp.group({ scale: 1.22 }, () => {
          disc(lamp, 'pen', [0.84, 1.13], [0, 0, -0.05], { glow: 1 }, 28);
          disc(lamp, 'reviewing', [0.88, 1.08], [0, 0, 0.02], { glow: 1 }, 28);
          disc(lamp, 'reviewing', [0, 0.88], [0, 0, 0], { clear: 0.74, glow: 1 }, 28);
          for (const [x, y, long] of [[-0.34, 0.12, 0.62], [-0.08, 0.28, 0.32]]) lamp.group({ at: [x, y, 0.04], lean: -0.7 }, () => front(lamp, 'text', [0.09, long], [0, 0, 0], { glow: 1 }));
        });
      });
      lamp.light('reviewing', 3.6, [-2.1, 1, 0.8], { strength: 0.55, day: 0.2 });
      lamp.light('reviewing', 1, [-1.95, 4.2, 1.2], { strength: 0.6, halo: 3, day: 0.3 });
      lamp.ray('reviewing', [4.9, 3.4], [-1.95, 4.2, 1.2], { turn: Math.PI + 0.5, tilt: 1.02, strength: 0.7, day: 0.9 });
    }, (lamp, t) => {
      lamp.rotation.y = Math.sin(t * 0.3) * 0.26;
    });
  });
}

// ── Needs you ────────────────────────────────────────────────────────────────────────────────────

/**
 * The key that answers a question, and the question that it throws into the air, taller than an orc.
 * The dot is a cursor, and waits. Nothing in town is brighter.
 */
export function signal(kit) {
  // High enough that the name and the crane of the next plot do not cover the question.
  const up = 3.1;
  const [lens, left, right] = [[0, 0.72 - up, 0], [-1.26, 0.1, 0], [1.26, 0.1, 0]];
  kit.pulse('waiting', 3.4, [0, 0.1, 0]);
  kit.group({ turn: FRONT }, () => {
    key(kit, 'wall', [1.7, 0.62], [0, 0, 0], { pen: 'waiting', ink: 'waiting', sign: SIGNS.prompt, on: true });
    kit.moving({ at: [0, up, 0] }, ask => {
      blocks(ask, 'waiting', SIGNS.ask, 0.42, [0, 1.12, 0], { glow: 1, pen: 'burnt' });
      blocks(ask, 'waiting', ['##'], 0.42, [0, 0.28, 0], { glow: 1, blink: 0.5, pen: 'burnt' });
      sheet(ask, 'waiting', [lens, right, left], [0, 0, 0], { glow: 1, clear: 0.78 });
      wire(ask, 'waiting', [[left, lens, right]], 0.05, { glow: 1 });
    }, (ask, t) => {
      ask.position.y = Math.sin(t * 0.9) * 0.1;
      ask.rotation.y = Math.sin(t * 0.37) * 0.16;
    });
  });
  kit.light('waiting', 5.4, [0.9, 0.8, 0.5], { strength: 0.8, day: 0.34 });
  halo(kit, 'waiting', [0, up + 1.8, 0], { strength: 0.8, day: 0.7 });
}

// ── Ready ────────────────────────────────────────────────────────────────────────────────────────

/** Half of a paper plane that flies to +z: its wing, and the side of its fold. */
const WING = [[0, 0, 1.2], [0.98, 0.12, -0.96], [0.12, 0.02, -0.96]];
const FOLD = [[0, 0, 1.2], [0.12, 0.02, -0.96], [0, -0.42, -0.86]];

/** A paper plane, 2.2 long, that flies to +z. There is no other in town, so it always means the same. */
function plane(kit) {
  for (const side of [-1, 1]) {
    const mirrored = points => points.map(([x, y, z]) => [x * side, y, z]);
    sheet(kit, 'ready', mirrored(WING), [0, 0, 0], { glow: 0.92 });
    sheet(kit, 'ready', mirrored(FOLD), [0, 0, 0], { glow: 0.92, shade: 0.72 });
    wire(kit, 'pen', [mirrored([WING[0], WING[1], WING[2], WING[0]]), mirrored([FOLD[1], FOLD[2], FOLD[0]])], 0.055, { glow: 1 });
  }
}

/** A paper plane on its stand, with its nose to the sky, and a runway of lights that points the way. */
export function bunting(kit) {
  const shine = { lit: 'ready' };
  kit.group(OUTCOME, () => {
    drum(kit, 'roof', [0.72, 0.18], [0, 0, 0], { sides: 12 });
    kit.bar('wall', [0, 0.16, 0], [0, 2.1, -0.1], 0.13);
    kit.moving({ at: [0, 2.5, 0] }, glider => {
      glider.group({ turn: 2.2, tilt: -0.42, lean: 0.16, scale: 1.34 }, () => plane(glider));
    }, (glider, t) => {
      glider.position.y = Math.sin(t * 0.7) * 0.12;
      glider.rotation.z = Math.sin(t * 0.43) * 0.06;
    });
  });
  for (const [x, z] of [...[0, 1, 2, 3, 4].map(i => [-2.3 + i * 0.86, 2.5]), ...[0, 1, 2, 3, 4].map(i => [2.5, -2.3 + i * 0.86])]) {
    kit.box('roof', [0.26, 0.14, 0.26], [x, 0, z]);
    kit.box('ready', [0.18, 0.18, 0.18], [x, 0.14, z], { glow: 1 });
  }
  kit.light('ready', 4.4, [1.7, 1, 2], { strength: 0.4, day: 0.1 });
  halo(kit, 'ready', [1.95, 2.6, 1.95]);
}

// ── Done ─────────────────────────────────────────────────────────────────────────────────────────

/** Saved. A disk as tall as two orcs, with a tick on its label. */
export function flag(kit) {
  kit.group(OUTCOME, () => {
    block(kit, 'roof', [2.3, 0.2, 0.9]);
    floppy(kit, 'done', 2.05, [0, 0.2, -0.05], { tilt: -0.1, lit: true });
    kit.light('done', 3.2, [0, 0.9, 0.9], { strength: 0.4, day: 0.05 });
  });
}

// ── Failed, and over ─────────────────────────────────────────────────────────────────────────────

/** A monitor that has given up, with crossed-out eyes. */
const DEAD = ['# #   # #', ' #     # ', '# #   # #', '         ', '  #####  ', ' #     # '];

/** Everything came down. A bug sits on what is left of a run that failed. */
export function ruin(kit, { level, state }) {
  const failed = state === 'failed';
  kit.shade([5.2, 5.2], [-0.1, 0.03, -0.1], 0.36);
  block(kit, 'roof', [3.5, 0.2, 3.2], [-0.1, 0, -0.1]);
  // A cabinet that broke in two, and the printout that fell over it.
  block(kit, 'wall', [1.4, 1.5, 1.2], [-1, 0.2, -1]);
  wire(kit, 'pen', [[[-1.7, 1.7, -0.4], [-1.4, 2.1, -0.4], [-1.1, 1.6, -0.4], [-0.8, 2, -0.4], [-0.3, 1.5, -0.4]]], 0.06, { glow: 1 });
  block(kit, 'wall', [1.3, 1.5, 1.1], [0.62, 0.3, -1.05], { lean: -0.9, turn: 0.3 });
  kit.group({ at: [-1.35, 0.2, 0.7], turn: 0.5 }, () => {
    page(kit, [1.5, 0.8], [0, 0, 0], false, { tilt: -1.1 });
    page(kit, [1.5, 0.8], [0.06, 0.28, -0.62], false, { tilt: -1.9 });
  });
  monitor(kit, [1.9, 1.5, 1.5], [0.35, 0.22, 0.6], failed, { turn: FRONT - 0.12, tilt: -0.16, lean: 0.2, rows: DEAD, color: 'wall', ...(failed && { glass: 'tube', text: 'failed' }) });
  if (level > 2) monitor(kit, [1.2, 0.95, 1], [-0.6, 0.2, 1.5], false, { turn: -0.6, lean: -1.5 });
  for (let i = 0; i < 8 + level * 2; i++) {
    const [x, , z] = spot(kit.random(-0.7, 2.2), kit.random(1.7, 2.4));
    kit.box(i % 3 ? 'wall' : 'roof', [kit.random(0.12, 0.34), 0.1, kit.random(0.14, 0.3)], [x, 0.02, z], { turn: kit.random(0, TAU), tilt: kit.random(-0.3, 0.3) });
  }
  kit.smoke('smoke', [-0.6, 1.5, -0.6], { size: 0.18, height: 2.6, count: 4, speed: 0.1 });
  if (!failed) return;
  kit.group({ at: [-0.95, 1.7, -0.95], turn: FRONT }, () => bug(kit, { color: 'tube', pen: 'failed', eyes: 'failed' }));
  kit.group({ at: [2.05, 0, 2.05], turn: FRONT }, () => {
    kit.bar('wall', [0, 0, 0], [0, 1, 0], 0.16);
    blocks(kit, 'failed', SIGNS.cross, 0.24, [0, 0.72, 0], { glow: 1, pen: 'burnt' });
  });
  kit.light('failed', 4, [1.6, 0.6, 1.8], { strength: 0.4, day: 0.08 });
  halo(kit, 'failed', [2.05, 1.7, 2.05]);
}
