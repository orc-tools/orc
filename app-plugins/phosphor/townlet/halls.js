// The three kinds of hall: a pile of monitors, a skyline of tape drives, and a
// printer whose printout is as tall as a tower. A screen glows and a page
// shines while somebody is at work.
import { solid } from '/js/townlet-draft.js';
import { block, dashed, disc, edges, FAINT, FRONT, front, keyboard, monitor, rim, sheet, TUBE, TURN, wire } from './craft.js';
import { page } from './paper.js';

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
  walls(kit, at, [w, d], wide => {
    const r = Math.min(0.36, wide * 0.21);
    front(kit, 'roof', [wide - 0.16, r * 2 + 0.2], [0, h - r * 2 - 0.32, 0.01]);
    for (const side of [-1, 1]) {
      reel(kit, [side * wide * 0.24, h - r - 0.22], r, on);
      front(kit, on ? 'glow' : 'tube', [wide * 0.17, h - r * 2 - 0.9], [side * wide * 0.24, 0.42, 0.01], on ? { glow: 0.7 } : {});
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

// ── What they look like on paper ─────────────────────────────────────────────────────────────────

/** Dashes, the way a drawing shows what is not there yet. */
const draft = (kit, lines) => wire(kit, 'planning', dashed(lines), 0.1, { glow: 1 });
/** They are on the dark glass of a screen, because yellow gets lost on paper. */
const GLASS = { clear: 0.3 };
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
    DRIVES.slice(0, 3).forEach(([at, size]) => {
      kit.box('tube', size, at, GLASS);
      draft(kit, edges(at, size));
    });
  },
  kit => {
    const [size, at] = [[3.2, 1.12, 2.2], [-0.05, 0.2, -0.36]];
    kit.box('tube', size, at, GLASS);
    draft(kit, edges(at, size));
    const [left, right] = [-1.15, 1.05].map(x => [0, 1, 2, 3].map(i => [x, ...fold(i)]));
    for (const i of [0, 1, 2]) sheet(kit, 'tube', [left[i], right[i], right[i + 1], left[i + 1]], [0, 0, 0], GLASS);
    draft(kit, [left, right, ...[1, 2, 3].map(i => [left[i], right[i]])]);
  },
];

const halls = [terminals, tapes, printer];
/** About how tall a hall is at every level, for whatever has to reach its roof. */
export const tops = [2.2, 3.4, 4.6, 5.6, 6.6];

export function hall(kit, { level, busy, state }) {
  const kind = kit.pick([0, 1, 2]);
  // Whoever is still planning only ever shows the plan of a hall.
  if (state === 'planning') return solid(kit, plans[kind]);
  kit.shade([5, 5], [0, 0.03, 0], 0.3);
  halls[kind](kit, level, busy);
  if (!busy) return;
  kit.light('light', 3.4, [0.6, 1, 2.3], { strength: 0.13, day: 0 });
  kit.light('light', 3.2, [2.3, 1, 0.5], { strength: 0.13, day: 0 });
}
