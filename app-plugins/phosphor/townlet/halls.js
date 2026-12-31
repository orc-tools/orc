// Three families of workshops: terminals, storage and printers. The plan and
// the finished machine share a drawing, down to which way the desk faces.
import { loop, solid } from '/js/townlet-draft.js';
import { block, dashed, disc, drum, edges, FAINT, FRONT, front, keyboard, monitor, rim, screen, sheet, spot, TAU, TUBE, TURN, vents, wire } from './craft.js';
import { page, stationery } from './paper.js';

/** Draws on both walls of a box that can be seen. `draw` gets how wide the wall is, and 0 for the left or 1 for the right one. Its +z leads away from the wall. */
function walls(kit, [x, y, z], [w, d], draw) {
  for (const side of [0, 1]) {
    kit.group({ at: [x + (side * w) / 2, y, z + ((1 - side) * d) / 2], turn: side * TURN }, () => draw(side ? d : w, side));
  }
}

// ── A pile of monitors ───────────────────────────────────────────────────────────────────────────

/** Every level puts one more monitor on the pile: its size, how high it stands and where it looks. */
const PILE = [
  [[2.6, 1.86, 2.1], 0.24, 0],
  [[2.1, 1.5, 1.8], 2.1, 0.42],
  [[1.75, 1.24, 1.5], 3.6, -0.46],
  [[1.4, 1, 1.25], 4.84, 0.2],
];

function terminals(kit, level, busy) {
  kit.group({ turn: FRONT }, () => {
    block(kit, 'roof', [3.3, 0.24, 3.1]);
    PILE.slice(0, level).forEach(([size, y, turn]) => monitor(kit, size, [0, y, -0.4], busy, { turn }));
    keyboard(kit, [2.2, 0.76], [0, 0.26, 1.1]);
    if (level < 3) return;
    // The computer that they belong to.
    block(kit, 'wall', [0.62, 1.7, 1.5], [1.72, 0, -0.1]);
    for (const y of [1.3, 1.06]) front(kit, FAINT, [0.44, 0.1], [1.72, y, 0.67]);
    front(kit, busy ? 'gold' : FAINT, [0.1, 0.1], [1.56, 0.5, 0.67], busy ? { glow: 1 } : {});
    if (level < 5) return;
    // Now it needs an antenna.
    kit.ball('pen', 0.13, [0, 5.88, -0.4], { detail: 1, glow: 1 });
    wire(kit, 'pen', [[[0, 5.9, -0.4], [-0.62, 6.8, -0.4]], [[0, 5.9, -0.4], [0.7, 6.62, -0.4]]], 0.07, { glow: 1 });
    for (const at of [[-0.62, 6.8, -0.4], [0.7, 6.62, -0.4]]) kit.ball('gold', 0.09, at, { detail: 1, lit: 'gold' });
    monitor(kit, [1.1, 0.86, 1], [-1.72, 0.02, 0.4], busy, { turn: -0.3 });
  });
}

// ── A skyline of tape drives ─────────────────────────────────────────────────────────────────────

/** A reel of tape that faces +z. */
function reel(kit, [x, y], r, on, z = 0.02) {
  kit.group({ at: [x, y, z], scale: [r, r, 1] }, () => {
    disc(kit, 'tube', [0, 1], [0, 0, 0], {});
    disc(kit, 'pen', [0.84, 1], [0, 0, 0.01], { glow: 1 });
    disc(kit, on ? 'glow' : 'roof', [0.3, 0.74], [0, 0, 0.01], on ? { glow: 0.85 } : {});
    for (let i = 0; i < 3; i++) kit.group({ lean: (i / 3) * Math.PI * 2 }, () => front(kit, 'tube', [0.2, 0.5], [0, 0.26, 0.02]));
    disc(kit, 'pen', [0, 0.18], [0, 0, 0.03], { glow: 1 }, 8);
  });
}

/** A cabinet with two reels at the top of each wall and two columns of tape below them. */
function drive(kit, at, [w, h, d], on) {
  block(kit, 'wall', [w, h, d], at);
  vents(kit, [w * 0.67, d * 0.52], [at[0], at[1] + h + 0.01, at[2]]);
  walls(kit, at, [w, d], wide => {
    const r = Math.min(0.36, wide * 0.21);
    const tall = h - r * 2 - 0.9;
    front(kit, 'roof', [wide - 0.16, r * 2 + 0.2], [0, h - r * 2 - 0.32, 0.01]);
    for (const side of [-1, 1]) {
      const x = side * wide * 0.24;
      reel(kit, [x, h - r - 0.22], r, on);
      front(kit, 'tube', [wide * 0.19, tall], [x, 0.42, 0.01]);
      if (on) {
        const fill = tall * (side > 0 ? 0.38 : 0.68);
        front(kit, 'glow', [wide * 0.13, fill], [x, 0.42, 0.02], { glow: 0.85 });
        front(kit, 'beam', [wide * 0.19, 0.08], [x, 0.42 + fill, 0.03], { glow: 1 });
      }
    }
    for (let i = 0; i < 3; i++) front(kit, on && i === 1 ? 'gold' : FAINT, [0.1, 0.07], [(i - 1) * 0.2, 0.2, 0.01], on && i === 1 ? { glow: 1 } : {});
  });
}

/** Every level adds a cabinet that is taller than the last: where it stands, and its size. */
const DRIVES = [
  [[0.9, 0.2, 0.86], [1.5, 1.7, 1.2]],
  [[-0.82, 0.2, 0.62], [1.46, 2.7, 1.3]],
  [[0.98, 0.2, -0.68], [1.36, 3.7, 1.3]],
  [[-0.6, 0.2, -0.92], [1.5, 4.7, 1.3]],
];

function tapes(kit, level, busy) {
  block(kit, 'roof', [3.8, 0.2, 3.6]);
  DRIVES.slice(0, level).forEach(([at, size]) => drive(kit, at, size, busy));
  if (level < 5) return;
  // A reel as large as an orc turns on the roof.
  kit.group({ at: [-0.6, 5.9, -0.92], turn: FRONT }, () => {
    wire(kit, 'pen', [[[-0.4, -1, 0], [0, 0, -0.12], [0.4, -1, 0]]], 0.09, { glow: 1 });
    kit.moving({ at: [0, 0, 0] }, big => reel(big, [0, 0], 0.94, busy), (big, t) => { big.rotation.z = busy ? -t * 0.5 : 0; });
  });
}

// ── A printout as tall as a tower ────────────────────────────────────────────────────────────────

/** How long one page is, and how far it leans. */
const [PAGE, LEAN] = [1.12, 0.34];
const RISE = PAGE * Math.cos(LEAN);

function printer(kit, level, busy) {
  block(kit, 'roof', [3.7, 0.2, 3.3]);
  block(kit, 'wall', [3.2, 1.12, 2.2], [-0.05, 0.2, -0.36]);
  walls(kit, [-0.05, 0.2, -0.36], [3.2, 2.2], (wide, side) => {
    front(kit, 'roof', [wide - 0.3, 0.42], [0, 0.56, 0.01]);
    if (side) {
      // The knob that feeds the paper.
      kit.group({ at: [0.5, 0.74, 0] }, () => kit.post('pen', [0.26, 0.24], [0, 0, 0], { tilt: TURN, sides: 12, shade: 0.8 }));
      return;
    }
    front(kit, 'tube', [1.9, 0.26], [-0.44, 0.64, 0.02]);
    for (let i = 0; i < 6; i++) front(kit, busy ? 'text' : FAINT, [0.17, 0.12], [-1.18 + i * 0.3, 0.71, 0.03], busy ? { glow: 1, blink: 0.3 } : {});
    for (let i = 0; i < 3; i++) front(kit, i || !busy ? FAINT : 'gold', [0.16, 0.16], [0.78 + i * 0.26, 0.69, 0.02], i || !busy ? {} : { glow: 1 });
  });
  // Paper that is still blank waits in front of it.
  for (let i = 0; i < 4; i++) kit.box('ground', [1.9, 0.09, 0.94], [-0.3 + (i % 2) * 0.05, 0.2 + i * 0.09, 1.24]);
  block(kit, 'tube', [2.5, 0.12, 0.5], [-0.05, 1.3, -0.4]);
  for (let i = 0; i < level; i++) {
    const back = i % 2;
    page(kit, [2.2, PAGE], [-0.05, 1.36 + i * RISE, -0.4 - (back ? PAGE * Math.sin(LEAN) : 0) + PAGE * Math.sin(LEAN) * 0.5], busy, { tilt: back ? LEAN : -LEAN });
  }
}

// ── The instrument benches ───────────────────────────────────────────────────────────────────────

/** A rack grows by one instrument per level. The last one supports the scope or the tape deck. */
function rack(kit, width, level, busy, plan) {
  const high = 0.22 + (level - 1) * 0.82;
  if (plan) {
    cabinetPlan(kit, [width, high, 1.86], [0, 0, 0]);
    return high;
  }
  block(kit, 'roof', [width + 0.26, 0.22, 2.24]);
  for (let i = 1; i < level; i++) {
    const y = 0.22 + (i - 1) * 0.82;
    block(kit, 'wall', [width, 0.79, 1.86], [0, y, 0]);
    front(kit, 'tube', [width * 0.52, 0.34], [-width * 0.14, y + 0.24, 0.94]);
    if (busy) front(kit, 'beam', [0.5 + (i * 3 % 5) * 0.23, 0.12], [-0.57, y + 0.36, 0.95], { glow: 1 });
    for (const x of [0.24, 0.36]) disc(kit, 'pen', [0, 0.13], [width * x, y + 0.39, 0.94], { glow: 1 }, 8);
  }
  return high;
}

/** A scope with a carry handle, two dials and a trace on the glass. */
function scope(kit, level, busy, plan) {
  kit.group({ turn: FRONT + 0.32 }, () => {
    const y = rack(kit, 3.6, level, busy, plan);
    const handle = [[-1.24, y + 1.9, 0], [-1.24, y + 2.32, 0], [1.24, y + 2.32, 0], [1.24, y + 1.9, 0]];
    if (plan) {
      cabinetPlan(kit, [3.6, 1.9, 2.1], [0, y, 0]);
      return draft(kit, [handle]);
    }
    block(kit, 'wall', [3.6, 1.9, 2.1], [0, y, 0]);
    wire(kit, 'pen', [handle], 0.14, { glow: 1 });
    vents(kit, [1.7, 0.55], [0, y + 1.91, -0.58]);
    for (const dy of [0.58, 1.33]) drum(kit, 'roof', [0.27, 0.18], [1.24, y + dy, 1.05], { tilt: TURN });
    screen(kit, [2.08, 1.34], [-0.42, y + 0.29, 1.07], busy, { glass: 'tube', draw() {
      for (let i = -2; i <= 2; i++) front(kit, 'glow', [0.026, 1.28], [i * 0.36, 0.03, 0.01]);
      for (const dy of [0.32, 0.67, 1.02]) front(kit, 'glow', [2, 0.026], [0, dy, 0.01]);
      const wave = Array.from({ length: 25 }, (_, i) => [(i - 12) * 0.08, 0.67 + (busy ? 0.46 * Math.sin(i * TAU / 12) : 0), 0.04]);
      wire(kit, busy ? 'text' : FAINT, [wave], 0.09, { glow: 1 });
    } });
  });
}

/** A tracking station. The terminal sits on the side away from the dish. */
function receiver(kit, level, busy, plan) {
  const high = 1.22 + (level - 1) * 0.9;
  kit.group({ turn: FRONT }, () => {
    const side = kit.pick([-1, 1]);
    if (plan) draft(kit, [...ring(1.92, 0.24), [[0, 0.24, -0.4], [0, high, -0.4]]]);
    else {
      drum(kit, 'roof', [1.92, 0.24]);
      kit.post('wall', [0.62, high - 0.24, 0.26], [0, 0.24, -0.4], { sides: 8 });
      for (let i = 1; i < level; i++) drum(kit, 'roof', [0.65, 0.14], [0, i * 0.9, -0.4]);
      monitor(kit, [1.42, 1.05, 1.22], [-0.62 * side, 0.24, 0.88], busy, { turn: 0.23 * side });
    }
    kit.group({ at: [0, high, -0.4], turn: 1.12 * side, tilt: 0.79 }, () => {
      const feed = [0, 1.88, 0];
      const struts = [0, 1, 2].map(i => [spot(i * TAU / 3, 1.42, 0.55), feed]);
      if (plan) {
        kit.post('tube', [0.32, 0.56, 1.68], [0, 0, 0], { ...GLASS, sides: 16 });
        return draft(kit, [...ring(1.68, 0.56), ...struts]);
      }
      kit.spun('wall', [[0.32, 0], [1.04, 0.16], [1.68, 0.55], [1.68, 0.64], [1.04, 0.3], [0.32, 0.14]], [0, 0, 0], { sides: 16 });
      wire(kit, 'pen', [loop(1.68, 0.64), ...struts], 0.085, { glow: 1 });
      wire(kit, FAINT, Array.from({ length: 8 }, (_, i) => [spot(i * FRONT, 0.32, 0.15), spot(i * FRONT, 1.04, 0.32), spot(i * FRONT, 1.68, 0.64)]), 0.055);
      drum(kit, busy ? 'glow' : 'roof', [0.22, 0.32], [0, 1.72, 0], { glow: busy });
    });
  });
}

// ── Magnetic storage ─────────────────────────────────────────────────────────────────────────────

/** Open reels above the case. The tape runs down around two guides to the head. */
function deck(kit, level, busy, plan) {
  kit.group({ turn: FRONT - 0.22 }, () => {
    const y = rack(kit, 3.7, level, busy, plan);
    if (plan) cabinetPlan(kit, [3.7, 1.62, 1.42], [0, y, -0.24]);
    else {
      block(kit, 'wall', [3.7, 1.62, 1.42], [0, y, -0.24]);
      block(kit, 'roof', [1.04, 0.45, 0.38], [0, y + 0.26, 0.65]);
      wire(kit, 'tube', [[[-1.77, y + 1.62, 0.56], [-1.13, y + 0.4, 0.56], [1.13, y + 0.4, 0.56], [1.77, y + 1.62, 0.56]]], 0.09);
    }
    for (const side of [-1, 1]) {
      const at = [side * 0.94, y + 1.78, 0.54];
      if (plan) kit.group({ at, tilt: TURN }, () => draft(kit, ring(0.86, 0)));
      else {
        kit.post('roof', [0.84, 0.28], [at[0], at[1], 0.24], { tilt: TURN, sides: 18 });
        reel(kit, at, 0.86, busy, at[2]);
        drum(kit, 'roof', [0.16, 0.26], [side * 1.1, y + 0.46, 0.47], { tilt: TURN, sides: 8 });
      }
    }
  });
}

/** A disk pack, with an arm that reaches across the uppermost platter. */
function disks(kit, level, busy, plan) {
  const high = 0.62 + level * 0.92;
  kit.group({ turn: FRONT, at: [-0.18, 0, -0.32] }, () => {
    if (plan) {
      kit.post('tube', [1.52, high], [0, 0, 0], { ...GLASS, sides: 16 });
      return draft(kit, [...ring(1.52, 0.24), ...ring(1.52, high), ...[-1.52, 1.52].map(x => [[x, 0.24, 0], [x, high, 0]])]);
    }
    drum(kit, 'roof', [1.72, 0.28]);
    kit.post('tube', [1.25, high - 0.28], [0, 0.28, 0], { sides: 16 });
    for (let i = 0; i <= level; i++) {
      const y = high - 0.92 * i;
      drum(kit, 'wall', [1.52, 0.36], [0, y - 0.34, 0], { sides: 16 });
      if (busy && i) kit.post('glow', [1.28, 0.1], [0, y + 0.23, 0], { sides: 16, glow: 1 });
    }
    drum(kit, 'roof', [0.48, 0.18], [0, high, 0]);
    block(kit, 'roof', [0.52, high + 0.42, 0.72], [1.83, 0, 0]);
    block(kit, 'wall', [1.26, 0.24, 0.42], [1.38, high + 0.22, 0.14]);
    monitor(kit, [1.38, 1.02, 1.16], [-0.87, 0.04, 1.64], busy, { turn: 0.38 });
  });
}

// ── A card reader and a drum plotter ─────────────────────────────────────────────────────────────

/** Three cards fan out of the hopper. Each column has one hole, at a different height on each card. */
function cards(kit, level, busy, plan) {
  kit.group({ turn: FRONT - 0.23 }, () => {
    const size = [3.36, 1.02, 2.05];
    if (plan) cabinetPlan(kit, size, [0, 0, 0]);
    else {
      block(kit, 'wall', size);
      block(kit, 'roof', [2.96, 0.18, 1.16], [0, 1.02, -0.2]);
      front(kit, 'tube', [2.6, 0.32], [-0.16, 0.44, 1.04]);
      block(kit, 'ground', [2.16, 0.1, 1.26], [-0.16, 0.48, 1.36], { tilt: 0.21 });
      front(kit, busy ? 'text' : FAINT, [0.18, 0.18], [1.42, 0.52, 1.04], { glow: busy });
    }
    for (const side of [-1, 0, 1]) {
      const h = 0.76 + level * 0.86 - Math.abs(side) * 0.27;
      kit.group({ at: [side * 0.54, 1, -0.17 - Math.abs(side) * 0.34], lean: -side * 0.27 }, () => {
        if (plan) return cabinetPlan(kit, [1.64, h, 0.1], [0, 0, 0]);
        block(kit, 'ground', [1.64, h, 0.1]);
        front(kit, 'band', [1.64, 0.29], [0, h - 0.42, 0.06], busy ? { lit: 'glow' } : {});
        for (let row = 0; row < level; row++) for (let i = 0; i < 6; i++) {
          const notch = (i * (2 + row) + side + 2) % 3;
          front(kit, 'pen', [0.14, 0.19], [(i - 2.5) * 0.24, h - 0.72 - row * 0.86 - notch * 0.23, 0.06], busy ? { lit: 'light' } : {});
        }
      });
    }
  });
}

/** The plotter draws the wireframe hills that grow out on the empty boards. */
function plotter(kit, level, busy, plan) {
  const h = 0.96 + level * 0.86;
  kit.group({ turn: FRONT + 0.37 }, () => {
    if (plan) cabinetPlan(kit, [3.8, 0.6, 2.2], [0, 0, 0]);
    else {
      block(kit, 'roof', [3.8, 0.6, 2.2]);
      keyboard(kit, [2.45, 0.74], [0, 0.6, 0.58]);
    }
    kit.group({ at: [0, 0.65, -0.13], tilt: -0.18 }, () => {
      if (plan) return cabinetPlan(kit, [3, h, 0.16], [0, 0, 0]);
      block(kit, 'ground', [3, h, 0.16]);
      for (const y of [0.16, h]) {
        drum(kit, 'wall', [0.26, 3.42], [1.71, y, 0], { lean: TURN });
        kit.bar('pen', [-1.96, y, 0], [1.96, y, 0], 0.28, { sides: 8 });
      }
      const lines = Array.from({ length: level * 2 }, (_, row) => Array.from({ length: 13 }, (_, i) => {
        const peak = 0.7 * Math.exp(-((i - 5 - Math.sin(row * 0.8)) ** 2) / 3) + 0.38 * Math.exp(-((i - 9) ** 2) / 2);
        return [(i - 6) * 0.217, 0.48 + row * 0.42 + peak, 0.12];
      }));
      wire(kit, busy ? 'pen' : FAINT, lines, 0.055, { glow: busy });
    });
  });
}

// ── What they look like on paper ─────────────────────────────────────────────────────────────────

/** Leave a gap between arcs. The individual sides are too short to take a dash. */
const ring = (radius, y) => {
  const points = loop(radius, y, 36);
  return Array.from({ length: 12 }, (_, i) => points.slice(i * 3, i * 3 + 3));
};
/** Dashes, the way a drawing shows what is not there yet. */
const draft = (kit, lines) => wire(kit, 'planning', dashed(lines), 0.1, { glow: 1 });
/** They are on the dark glass of a screen, because yellow gets lost on paper. */
const GLASS = { clear: 0.3 };
function cabinetPlan(kit, size, at) {
  kit.box('tube', size, at, GLASS);
  draft(kit, edges(at, size));
}
/** Where the pages of a printout are folded, seen from the front. */
const fold = i => [1.36 + i * RISE, -0.4 + (i % 2 ? -0.5 : 0.5) * PAGE * Math.sin(LEAN)];

const plans = [
  // Without the line around its foot, which would look like one more screen from the front.
  kit => kit.group({ turn: FRONT }, () => {
    PILE.slice(0, 3).forEach(([[w, h, d], y, turn], i) => kit.group({ at: [0, y, -0.4], turn }, () => {
      const face = (wide, low, high) => [[-wide, low, d / 2], [wide, low, d / 2], [wide, high, d / 2], [-wide, high, d / 2], [-wide, low, d / 2]];
      kit.group({ scale: [w, h, d] }, () => kit.slab('tube', TUBE, 1, [0, 0, 0], GLASS));
      draft(kit, [face(w / 2, 0, h), ...(i ? [] : [face(w * 0.38, h * 0.28, h * 0.86)]), [[w / 2, h, d / 2], [w / 2, h, 0], [w * 0.3, h, -d / 2], [w * -0.3, h, -d / 2], [w / -2, h, 0], [w / -2, h, d / 2]]]);
    }));
  }),
  kit => {
    draft(kit, [rim([0, 0.24, 0], [3.8, 3.6])]);
    DRIVES.slice(0, 3).forEach(([at, size]) => cabinetPlan(kit, size, at));
  },
  kit => {
    cabinetPlan(kit, [3.2, 1.12, 2.2], [-0.05, 0.2, -0.36]);
    const [left, right] = [-1.15, 1.05].map(x => [0, 1, 2, 3].map(i => [x, ...fold(i)]));
    for (const i of [0, 1, 2]) sheet(kit, 'tube', [left[i], right[i], right[i + 1], left[i + 1]], [0, 0, 0], GLASS);
    draft(kit, [left, right, ...[1, 2, 3].map(i => [left[i], right[i]])]);
  },
];

// The middle of each row is the compact machine that fits between the two pages in Agents.
const halls = [[receiver, terminals, scope], [deck, tapes, disks], [cards, printer, plotter]];
const layouts = [
  { at: [-0.46, 0, -0.12], turn: 0.3 }, { at: [-0.14, 0, -0.05], turn: -0.25 },
  { at: [-0.42, 0, -0.17] }, { at: [-0.36, 0, -0.31], turn: 0.14 },
];
/** The crane needs to clear the open reels even on the very first floor. */
export const tops = [2.8, 3.6, 4.6, 5.6, 6.6];

export function hall(kit, { level, busy, state }, miniature = false) {
  // Townlet seeds the hall with the run id. Choose before any level or state can change the draw.
  const kind = kit.pick([0, 1, 2]);
  const compact = halls[kind][1];
  const machine = miniature ? compact : kit.pick(halls[kind]);
  const planning = state === 'planning';
  const draw = () => {
    if (planning && machine === compact) return plans[kind](kit);
    if (!planning) kit.shade([5, 5], [0, 0.03, 0], 0.3);
    machine(kit, level, busy, planning);
  };
  const place = () => {
    if (miniature) return draw();
    stationery(kit);
    // Keep the corners of the wider cabinets off the runway and crane foot.
    const width = machine === printer || machine === tapes ? 0.89 : 1;
    kit.group({ ...kit.pick(layouts), scale: [width, 1, width] }, draw);
  };
  if (planning) return solid(kit, place);
  place();
  if (!busy) return;
  kit.light('light', 3.4, [0.6, 1, 2.3], { strength: 0.13, day: 0 });
  kit.light('light', 3.2, [2.3, 1, 0.5], { strength: 0.13, day: 0 });
}
