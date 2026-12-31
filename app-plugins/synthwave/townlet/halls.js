// What the runs live in: the record shops, skyline and clubs of the strip.
// They stay within 1.9 of their middle, because the crew walks around them, and
// below 7 with whatever stands on the roof.
import { blown, crate, drawPlanLines, loop, solid } from '/js/townlet-draft.js';
import { keys, knob, meter, speaker, spool } from './gear.js';
import { both, facets, FRONT, plate, sides, track, tube, TURN } from './neon.js';
import { arch } from './street.js';

/** A door with light behind it. It stands on `at` and faces +z. */
function door(kit, [x, y, z], [w, h], on) {
  kit.box('dark', [w + 0.14, h + 0.08, 0.06], [x, y, z]);
  kit.box('glass', [w, h, 0.05], [x, y, z + 0.03], { lit: on && 'light' });
  kit.box('dark', [0.05, h, 0.03], [x, y, z + 0.06]);
}

// ── The stereo ───────────────────────────────────────────────────────────────────────────────────

/** Every component from the ground up: how wide and how tall it is, and what is on its front. */
const COMPONENTS = [
  [3.4, 1.62, (kit, busy) => {
    both(side => speaker(kit, 0.6, [side * 0.98, 0.84, 0], busy));
    door(kit, [0, 0, 0], [0.42, 0.8], busy);
    kit.box('roof', [0.8, 0.09, 0.34], [0, 0.96, 0.15]);
  }],
  [3.1, 1.02, (kit, busy, side) => {
    if (side) {
      meter(kit, [2.5, 0.68], [0, 0.5, 0], busy);
      return;
    }
    // The deck, with the tape in it.
    kit.box('dark', [1.62, 0.8, 0.06], [-0.56, 0.1, 0]);
    kit.box('glass', [1.4, 0.58, 0.05], [-0.56, 0.21, 0.03], { lit: busy && 'light' });
    both(at => {
      kit.post('dark', [0.24, 0.05], [-0.56 + at * 0.36, 0.5, 0.06], { tilt: TURN, sides: 9 });
      kit.post('white', [0.1, 0.06], [-0.56 + at * 0.36, 0.5, 0.08], { tilt: TURN, sides: 6 });
    });
    for (let i = 0; i < 4; i++) kit.box(i ? 'metal' : 'pink', [0.2, 0.16, 0.1], [0.5 + i * 0.27, 0.2, 0], { lit: !i && busy && 'pink' });
    kit.box('glass', [1, 0.26, 0.05], [0.9, 0.56, 0], { lit: busy && 'yellow' });
  }],
  [3.1, 0.86, (kit, busy, side) => {
    // The dial of the radio.
    kit.box('dark', [2.76, 0.6, 0.06], [0, 0.13, 0]);
    kit.box('orange', [1.7, 0.36, 0.05], [side ? 0.42 : -0.42, 0.25, 0.03], { lit: busy && 'orange', shade: 0.9 });
    kit.box('failed', [0.07, 0.42, 0.06], [side ? 0.1 : -0.1, 0.22, 0.05]);
    knob(kit, 0.22, [side ? -0.96 : 0.96, 0.43, 0.05], 'white');
  }],
  [2.7, 1.02, (kit, busy, side) => {
    if (!side) {
      meter(kit, [2.2, 0.68], [0, 0.5, 0], busy, 6);
      return;
    }
    both(at => speaker(kit, 0.36, [at * 0.66, 0.5, 0], busy, 'violet'));
  }],
];
const STEPS = COMPONENTS.reduce((all, [, tall]) => [...all, all[all.length - 1] + tall], [0.12]);

function stereo(kit, level, busy) {
  kit.box('dark', [3.6, 0.12, 3.6]);
  const count = Math.min(4, level);
  COMPONENTS.slice(0, count).forEach(([wide, tall, front], i) => {
    kit.group({ at: [0, STEPS[i], 0] }, () => {
      kit.box(i % 2 ? 'case' : 'wall', [wide, tall - 0.06, wide], [0, 0, 0], { round: 0.07 });
      kit.box('dark', [wide - 0.2, 0.08, wide - 0.2], [0, tall - 0.07, 0]);
      sides(kit, side => kit.group({ at: [0, 0, wide / 2] }, () => front(kit, busy, side)));
      tube(kit, 'pink', [[-wide / 2, tall - 0.06, wide / 2], [wide / 2, tall - 0.06, wide / 2], [wide / 2, tall - 0.06, -wide / 2]], 0.07, { lit: busy && 'pink' });
    });
  });
  const [wide, top] = [COMPONENTS[count - 1][0], STEPS[count]];
  // The reels of the tape that is on right now.
  for (const x of [-0.24, 0.24]) {
    const at = [x * wide, top, -x * wide];
    if (busy) kit.moving({ at }, reel => spool(reel, wide * 0.25), (reel, t) => { reel.rotation.y = -t * 0.9; });
    else kit.group({ at }, () => spool(kit, wide * 0.25));
  }
  if (level < 5) return;
  both(side => {
    const [foot, tip] = [[side * 0.4 - 0.7, top, -0.7 - side * 0.4], [side * 1.05 - 0.7, top + 1.9, -0.7 - side * 1.05]];
    kit.bar('metal', foot, tip, 0.07);
    kit.ball('pink', 0.12, tip, { detail: 0, glow: busy ? 1 : 0.2 });
  });
}

// ── The tower ────────────────────────────────────────────────────────────────────────────────────

/** Windows in rows, some of them dark. Their middle is at [0, y] and they face +z. */
function panes(kit, [columns, rows], [w, h], [gapX, gapY], [y, z], busy) {
  for (let i = 0; i < columns; i++) {
    for (let k = 0; k < rows; k++) {
      kit.window([w, h], [(i - (columns - 1) / 2) * gapX, y + k * gapY, z], { lit: busy && kit.chance(0.72) && kit.pick(['light', 'light', 'warm', 'pink']) });
    }
  }
}

/** Every part of the tower that a level adds: how wide it is and how tall. */
const SHAFT = [[2.6, 1.1], [2.6, 1.1], [2.05, 1.04], [1.5, 1.04]];

function tower(kit, level, busy) {
  const neon = { lit: busy && 'pink' };
  const [ground, half] = [1.24, 1.7];
  kit.box('dark', [half * 2 + 0.16, 0.12, half * 2 + 0.16]);
  kit.box('wall', [half * 2, ground - 0.12, half * 2], [0, 0.12, 0]);
  sides(kit, () => {
    kit.box('dark', [2.9, 0.66, 0.05], [0, 0.2, half]);
    for (let i = 0; i < 5; i++) if (i !== 2) kit.box('glass', [0.48, 0.54, 0.05], [(i - 2) * 0.57, 0.26, half + 0.03], { lit: busy && 'light' });
    door(kit, [0, 0.12, half + 0.02], [0.44, 0.66], busy);
    kit.box('roof', [3.2, 0.1, 0.44], [0, 0.94, half + 0.2]);
    tube(kit, 'pink', [[-1.6, 0.99, half + 0.44], [1.6, 0.99, half + 0.44]], 0.08, neon);
  });
  tube(kit, 'pink', [[-half, ground + 0.02, half], [half, ground + 0.02, half], [half, ground + 0.02, -half]], 0.08, neon);

  let y = ground;
  SHAFT.slice(0, level - 1).forEach(([wide, tall], i) => {
    kit.box('case', [wide, tall, wide], [0, y, 0]);
    kit.group({ at: [0, y, 0] }, () => sides(kit, () => {
      panes(kit, [Math.round(wide / 0.44), 2], [0.27, 0.33], [0.42, 0.49], [0.14, wide / 2], busy);
    }));
    // The light runs up along its corners.
    for (const [x, z] of [[1, 1], [-1, 1], [1, -1]]) tube(kit, x > 0 && z > 0 ? 'pink' : 'violet', [[x * wide / 2, y, z * wide / 2], [x * wide / 2, y + tall, z * wide / 2]], 0.09, { lit: busy && (x > 0 && z > 0 ? 'pink' : 'violet') });
    y += tall;
    kit.box('wall', [wide + 0.1, 0.1, wide + 0.1], [0, y - 0.05, 0]);
    if (SHAFT[i + 1]?.[0] !== wide || i === level - 2) tube(kit, 'pink', [[-wide / 2, y + 0.06, wide / 2], [wide / 2, y + 0.06, wide / 2], [wide / 2, y + 0.06, -wide / 2]], 0.08, neon);
  });
  // The sign on its roof.
  const size = [1.5, 1.35, 1.25, 1.05, 0.65][level - 1];
  kit.group({ at: [0, y + 0.1, 0], turn: FRONT }, () => {
    both(side => kit.bar('dark', [side * size * 0.6, 0, -0.1], [side * size * 0.6, 0.3, 0], 0.09));
    const triangle = (grow, z, color) => tube(kit, color, [[-size - grow, 0.24 - grow * 0.6, z], [size + grow, 0.24 - grow * 0.6, z], [0, size * 1.6 + 0.24 + grow, z], [-size - grow, 0.24 - grow * 0.6, z]], 0.11, { lit: busy && color });
    triangle(0, 0, 'pink');
    triangle(-0.34 * size, 0.04, 'violet');
  });
  if (level >= 5) {
    kit.bar('metal', [-0.4, y, -0.4], [-0.4, y + 1.3, -0.4], 0.07);
    kit.ball('failed', 0.11, [-0.4, y + 1.35, -0.4], { detail: 0, glow: 1, blink: 0.4 });
  }
}

// ── The synthesizers ─────────────────────────────────────────────────────────────────────────────

/** How wide every synthesizer is. They stand flush at the back, so the keys of each lie open. */
const SYNTHS = [3.7, 3.1, 2.5, 1.9, 1.3];

function synths(kit, level, busy) {
  const back = -SYNTHS[0] / 2;
  let y = 0;
  SYNTHS.slice(0, level).forEach((wide, i) => {
    const [body, panel] = [i ? 0.5 : 0.86, 0.38];
    kit.group({ at: [back + wide / 2, y, back + wide / 2] }, () => {
      const half = wide / 2;
      kit.box(i % 2 ? 'case' : 'wall', [wide, body, wide], [0, 0, 0], { round: 0.05 });
      kit.box('dark', [wide - 0.6, panel, wide - 0.6], [-0.3, body, -0.3]);
      sides(kit, side => {
        // Seen from either side, the panel starts at the same end.
        const shift = side ? 0.3 : -0.3;
        keys(kit, wide - 0.62, [shift, body, half - 0.03], busy);
        const inner = wide - 0.6;
        kit.box('glass', [inner * 0.34, 0.2, 0.04], [shift - inner * 0.28, body + 0.1, half - 0.6], { lit: busy && 'light' });
        for (let k = 0; k < Math.round(inner * 1.3); k++) knob(kit, 0.075, [shift + inner * 0.02 + k * 0.3, body + 0.2, half - 0.6], k % 2 ? 'roof' : 'white');
        const count = Math.max(2, Math.round(wide / 0.62));
        if (i) for (let k = 0; k < count; k++) kit.window([0.34, 0.24], [(k - (count - 1) / 2) * (wide / count), 0.13, half], { lit: busy && kit.chance(0.8) && 'light' });
        else {
          door(kit, [0, 0, half], [0.46, 0.66], busy);
          for (const x of [-1.42, -0.86, 0.86, 1.42]) kit.window([0.4, 0.36], [x, 0.28, half], { lit: busy && 'light' });
        }
      });
      // The two corners where no keys are.
      kit.box('roof', [0.56, 0.12, 0.56], [half - 0.3, body, half - 0.3]);
      kit.post('metal', [0.17, 0.1], [half - 0.3, body + 0.12, half - 0.3], { sides: 9 });
      tube(kit, 'violet', [[-half, 0.03, half + 0.03], [half + 0.03, 0.03, half + 0.03], [half + 0.03, 0.03, -half]], 0.07, { lit: busy && 'violet' });
    });
    y += body + panel;
  });
  const wide = SYNTHS[level - 1] - 0.6;
  kit.group({ at: [back + wide / 2, y, back + wide / 2] }, () => {
    kit.box('roof', [wide + 0.06, 0.08, wide + 0.06]);
    // An aerial, so that everyone can hear it.
    if (level >= 5) {
      kit.bar('metal', [0, 0.08, 0], [0, 1.1, 0], 0.08);
      kit.ball('pink', 0.24, [0, 1.2, 0], { detail: 1, glow: busy ? 1 : 0.2 });
    }
  });
}

// ── Record row ───────────────────────────────────────────────────────────────────────────────────

// Leave the crew their path past the corners of a hall that stands at an angle.
const facing = turn => ({ turn: FRONT + turn, scale: [0.95, 1, 0.95] });

/** A jukebox you can walk into. The grille gets taller as more records go in. */
function jukebox(kit, level, busy, tint, side) {
  const high = 1.36 + 0.64 * level;
  kit.group(facing(side * 0.24), () => {
    kit.box('jet', [3.6, 0.23, 1.64]);
    plate(kit, 'case', arch(1.72, high), 1.48, [0, 0.2, -0.74]);
    for (const [r, z, color, lit] of [[1.6, 0.74, tint, busy], [1.39, 0.78, 'jet'], [1.25, 0.82, 'disc.1', busy], [1.12, 0.86, 'dark']]) {
      plate(kit, color, arch(r, high), 0.05, [0, 0.2, z], { lit: lit && color });
    }
    speaker(kit, 0.86, [0, high + 0.2, 0.92], busy, 'pink');
    for (let i = -4; i <= 4; i++) kit.box('gold', [0.09, high - 1.12, 0.06], [i * 0.22, 0.32, 0.92]);
    kit.box('chrome', [2.36, 0.12, 0.16], [0, high - 0.76, 0.94]);
    door(kit, [0, 0.2, 1], [0.68, 0.85], busy);
    both(s => {
      for (const y of [0.36, high - 0.64]) kit.box('chrome', [0.64, 0.15, 0.32], [s * 1.43, y, 0.8]);
    });
  });
}

const GLINT = facets([0.32, Math.PI + 0.32].flatMap(a => [...track(0.6, 1.48, a, a + 0.35), ...track(0.6, 1.48, a + 0.42, a + 0.51)]));

/** A giant single leans against the roof of a round record shop. */
function vinyl(kit, level, busy, tint, side) {
  const roof = 0.58 + level * 0.62;
  kit.post('wall', [1.68, roof], [0, 0, 0], { sides: 16 });
  for (let i = 0; i < level; i++) {
    const y = roof - i * 0.62;
    kit.post('glass', [1.71, 0.36], [0, y - 0.49, 0], { sides: 16, lit: busy && (i % 2 ? tint : 'warm') });
    kit.post('dark', [1.83, 0.1], [0, y - 0.1, 0], { sides: 16 });
  }
  kit.post(tint, [1.86, 0.1], [0, roof, 0], { sides: 16, lit: busy && tint });
  kit.post('dark', [1.73, 0.04], [0, roof + 0.1, 0], { sides: 16 });
  kit.group({ turn: FRONT }, () => {
    for (let i = -4; i < 4; i++) kit.group({ turn: (i + 0.5) * TURN / 4 }, () => {
      kit.box('wall', [0.1, roof - 0.1, 0.1], [0, 0, 1.71]);
    });
    door(kit, [0, 0, 1.75], [0.72, 0.98], busy);
    kit.group({ at: [0, roof + 1.27, -0.22], turn: side * 0.3, tilt: TURN - 0.48 }, () => {
      kit.post(tint, [1.64, 0.18], [0, 0, 0], { sides: 24, lit: busy && tint });
      kit.post('jet', [1.54, 0.04], [0, 0.18, 0], { sides: 24 });
      kit.mesh('glass', GLINT, [0, 0.23, 0], { shade: 1.8 });
      kit.post('disc.4', [0.6, 0.05], [0, 0.22, 0], { sides: 16, glow: busy ? 0.8 : 0 });
      kit.post('ivory', [0.22, 0.06], [0, 0.26, 0], { sides: 10 });
      kit.post('jet', [0.11, 0.06], [0, 0.31, 0], { sides: 8 });
    });
  });
}

// ── The skyline ──────────────────────────────────────────────────────────────────────────────────

/** Four towers stand like bars on the meter, with a listening booth down in front. */
const BLOCKS = [[-1.44, 0, 0.52], [-0.48, -0.64, 1], [0.48, 0.1, 0.72], [1.44, -0.08, 0.39]];
function skyline(kit, level, busy, tint, side) {
  kit.group(facing(side * 0.19), () => {
    BLOCKS.forEach(([x, z, share], i) => {
      const high = (2.32 + level * 0.82) * share;
      const color = [tint, 'disc.5', 'violet', 'disc.2'][i];
      kit.group({ at: [x * side, 0, z] }, () => {
        kit.box('case', [0.87, high, 1.12]);
        kit.box('jet', [0.75, high - 0.2, 0.04], [0, 0.1, 0.56]);
        for (let y = high - 0.5; y > 0.12; y -= 0.39) kit.box(color, [0.61, 0.21, 0.05], [0, y, 0.59], { lit: busy && color });
        kit.box(color, [0.91, 0.14, 1.16], [0, high, 0], { lit: busy && color });
        kit.box('metal', [0.53, 0.14, 0.72], [0, high + 0.14, 0]);
      });
    });
    kit.box('wall', [2.06, 0.95, 0.74], [0, 0, 1.04]);
    door(kit, [0, 0, 1.42], [0.6, 0.78], busy);
    both(s => kit.window([0.42, 0.48], [s * 0.67, 0.23, 1.42], { lit: busy }));
    kit.box(tint, [2.2, 0.12, 0.84], [0, 0.95, 1.04], { lit: busy && tint });
  });
}

/** The local TV station. The robot on its screen goes to sleep with the crew. */
function television(kit, level, busy, tint, side) {
  const deck = 0.38 + level * 0.63;
  kit.group(facing(side * 0.2), () => {
    kit.box('case', [2.58, deck, 2.02]);
    for (let i = 0; i < level; i++) kit.box('glass', [2.36, 0.32, 0.06], [0, deck - 0.48 - i * 0.63, 1.01], { lit: busy && 'warm' });
    door(kit, [0, 0, 1.07], [0.58, 0.8], busy);
    kit.group({ at: [0, deck - 0.08, 0.18], tilt: -0.24 }, () => {
      kit.box('wall', [3.76, 2.34, 1.22], [0, 0, 0], { round: 0.16 });
      kit.box('jet', [2.87, 1.98, 0.12], [-0.26, 0.18, 0.6], { round: 0.1 });
      kit.box('glass', [2.58, 1.69, 0.08], [-0.26, 0.32, 0.7], { shade: 0.55 });
      both(s => {
        kit.box(tint, [0.34, busy ? 0.65 : 0.11, 0.05], [-0.26 + s * 0.59, 1.04, 0.76], { lit: busy && tint });
        kit.bar('chrome', [0, 2.25, 0], [s * 1.02, 3.24, 0], 0.08);
        kit.ball(tint, 0.12, [s * 1.02, 3.24, 0], { detail: 0, lit: busy && tint });
      });
      kit.box(tint, [0.53, 0.11, 0.05], [-0.26, 0.76, 0.76], { lit: busy && tint });
      for (const y of [1.32, 1.86]) knob(kit, 0.22, [1.46, y, 0.62], 'dark');
      for (let i = 0; i < 4; i++) kit.box('dark', [0.38, 0.08, 0.05], [1.46, 0.31 + i * 0.17, 0.61]);
    });
  });
}

// ── The clubs ────────────────────────────────────────────────────────────────────────────────────

const peak = (wide, high) => [[-wide, 0], [0, high], [wide, 0]];

/** A laser pyramid. Receding A-frames over a keyboard that spans the entrance. */
function prism(kit, level, busy, tint, side) {
  const high = 2.25 + level * 0.76;
  kit.group(facing(side * 0.26), () => {
    plate(kit, 'case', peak(1.78, high), 1.32, [0, 0, -0.66]);
    for (let i = 0; i <= level; i++) {
      const z = 0.68 - i * 1.36 / level;
      const color = i % 2 ? 'pink' : tint;
      tube(kit, color, peak(1.8, high).map(([x, y]) => [x, y + 0.04, z]), 0.13, { lit: busy && color });
    }
    plate(kit, 'jet', peak(1.6, high * 0.86), 0.06, [0, 0, 0.67]);
    for (let i = 1; i < 6; i++) {
      const y = 0.7 + (high * 0.82 - 0.7) * i / 6;
      kit.box(`disc.${6 - i}`, [2.98 * (1 - y / (high * 0.82)), 0.15, 0.06], [0, y, 0.74], { glow: busy ? 0.9 : 0 });
    }
    kit.box('dark', [2.78, 0.69, 0.54], [0, 0, 0.99]);
    keys(kit, 2.7, [0, 0.69, 1.26], busy);
    door(kit, [0, 0, 1.27], [0.48, 0.59], busy);
  });
}

/** The planetarium, with a ringed planet above the observation decks. */
function planetarium(kit, level, busy, tint, side) {
  const high = 0.7 + level * 0.55;
  kit.post('dark', [1.64, 0.41, 1.28], [0, 0, 0], { sides: 10 });
  kit.post('case', [1.26, high - 0.4, 0.72], [0, 0.4, 0], { sides: 10 });
  for (let i = 0; i < level; i++) {
    const radius = 1.54 - 0.12 * i;
    kit.post('glass', [radius - 0.23, 0.3], [0, 0.95 + 0.55 * i, 0], { sides: 12, lit: busy && 'screen.2' });
    kit.post('wall', [radius, 0.13, radius - 0.16], [0, 1.25 + 0.55 * i, 0], { sides: 12 });
  }
  kit.group({ turn: FRONT }, () => {
    door(kit, [0, 0.03, 1.46], [0.58, 0.84], busy);
    kit.post('metal', [0.18, 0.64], [0, high, 0], { sides: 8 });
    kit.group({ at: [0, high + 1.49, 0], lean: side * 0.44, tilt: -0.26 }, () => {
      kit.ball('roof', 1.16, [0, 0, 0], { detail: 2 });
      // Both edges of each stripe follow the curve so it never sinks into the planet.
      const radius = y => Math.sqrt(1.19 ** 2 - y * y);
      for (const [y, color] of [[-0.62, 'pink'], [-0.39, 'disc.3'], [0.45, 'pink']]) {
        kit.post(color, [radius(y), 0.12, radius(y + 0.12)], [0, y, 0], { sides: 20, lit: busy && color });
      }
      kit.ring(tint, [1.8, 0.2], [0, 0, 0], { sides: 20, lit: busy && tint });
    });
  });
}

// ── The plans ────────────────────────────────────────────────────────────────────────────────────

/** The three stacks as a hologram: [half width, foot, top, setback]. */
const PLANS = [
  [[1.7, 0.12, 1.74], [1.55, 1.74, 2.76], [1.55, 2.76, 3.62]],
  [[1.7, 0.12, 1.24], [1.3, 1.24, 2.34], [1.3, 2.34, 3.44]],
  [[1.85, 0.12, 0.86], [1.55, 0.86, 1.74, 0.3], [1.25, 1.74, 2.62, 0.6], [0.95, 2.62, 3, 0.9]],
];
const square = (half, y) => [[-half, y, half], [half, y, half], [half, y, -half], [-half, y, -half], [-half, y, half]];

function stack(kit, kind) {
  for (const [half, foot, top, off = 0] of PLANS[kind]) {
    kit.group({ at: [-off, 0, -off] }, () => {
      kit.box('jet', [half * 2, top - foot, half * 2], [0, foot, 0], { clear: 0.55 });
      for (const y of [foot, top]) tube(kit, 'planning', square(half, y), 0.075, { glow: 1 });
      for (const [x, z] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) kit.bar('planning', [x * half, foot, z * half], [x * half, top, z * half], 0.075, { glow: 1 });
    });
  }
  if (kind === 0) both(s => kit.group({ at: [s * 0.74, 3.64, -s * 0.74] }, () => tube(kit, 'planning', loop(0.72, 0, 12), 0.07, { glow: 1 })));
  if (kind === 1) drawPlanLines(kit, [[-1.2, 3.67, 0], [1.2, 3.67, 0], [0, 5.62, 0], [-1.2, 3.67, 0]]);
}

/** Each venue travels with its own silhouette for the projector. */
const glass = { glass: 'jet' };
export const halls = [
  [
    [stereo, kit => stack(kit, 0)],
    [vinyl, kit => {
      blown(kit, [[1.68, 0], [1.68, 2.44]], [0, 1], glass);
      kit.group({ at: [0, 3.71, -0.22], tilt: TURN - 0.48 }, () => drawPlanLines(kit, loop(1.64, 0), loop(0.6, 0)));
    }],
    [jukebox, kit => {
      plate(kit, 'jet', arch(1.72, 3.28), 1.48, [0, 0, -0.74], { clear: 0.55 });
      both(s => drawPlanLines(kit, arch(1.72, 3.28).map(([x, y]) => [x, y, s * 0.74])));
      kit.group({ at: [0, 3.28, 0.78], tilt: TURN }, () => drawPlanLines(kit, loop(0.86, 0)));
    }],
  ],
  [
    [tower, kit => stack(kit, 1)],
    [skyline, (kit, side) => BLOCKS.forEach(([x, z, share]) => crate(kit, [0.87, 4.78 * share, 1.12], [x * side, 0, z], glass))],
    [television, kit => {
      crate(kit, [2.58, 2.27, 2.02], [0, 0, 0], glass);
      crate(kit, [3.76, 2.34, 1.22], [0, 2.27, 0], glass);
      drawPlanLines(kit, [[-1.02, 5.6, 0], [0, 4.61, 0], [1.02, 5.6, 0]]);
    }],
  ],
  [
    [synths, kit => stack(kit, 2)],
    [prism, kit => {
      plate(kit, 'jet', peak(1.78, 4.53), 1.32, [0, 0, -0.66], { clear: 0.55 });
      for (const z of [-0.66, 0, 0.66]) drawPlanLines(kit, peak(1.78, 4.53).map(([x, y]) => [x, y, z]));
      crate(kit, [2.78, 0.69, 0.54], [0, 0, 0.99], glass);
    }],
    [planetarium, (kit, side) => {
      blown(kit, [[1.64, 0], [1.1, 2.35]], [0, 1], glass);
      kit.group({ at: [0, 3.84, 0], lean: side * 0.44 }, () => {
        drawPlanLines(kit, loop(1.8, 0));
        kit.group({ tilt: TURN }, () => drawPlanLines(kit, loop(1.16, 0)));
      });
    }],
  ],
];

/** A hall that somebody is still thinking about. It turns slowly in the light of the projector. */
export function plan(kit, sketch) {
  // Smoked glass and bold lines show better than a plan that can be seen through.
  solid(kit, () => kit.moving({ at: [0, 0.42, 0], scale: 0.94 }, sketch, (drawing, t) => {
    drawing.rotation.y = t * 0.12;
    drawing.position.y = Math.sin(t * 0.6) * 0.08;
  }));
}
