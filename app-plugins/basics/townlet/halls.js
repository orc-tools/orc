// The folded halls of Basics and their plans. Glass, doors and open ends
// look at +x and +z, where the viewer is.
import { blown, drawPlanLines as draft } from '/js/townlet-draft.js';
import { between, card, crumple, FRONT, pencil, TURN } from './paper.js';

/** What a window looks like. Someone at work has the light on, by day as well. */
const pane = busy => (busy ? ['pane', { glow: 0.9 }] : ['glass', {}]);

/** Screwed-up paper that rises from whoever is at work. */
const smoke = (kit, at) => kit.smoke('smoke', at, { size: 0.24, height: 2.3, count: 4, speed: 0.1 });

// ── Long houses, stacked crosswise ───────────────────────────────────────────────────────────────

const WIDE = 1.56;
const TALL = 0.96;
const STEEP = 0.82;
/** Where each level puts its house. The ridge runs along z, or along x when it is turned. */
const HOUSES = [
  { at: [-0.3, 0, 0], long: 3.1 },
  { at: [0.85, 0, -0.95], long: 2.7, turn: TURN },
  { at: [0.1, 1.38, 0.5], long: 3.7, turn: TURN },
  { at: [0.4, 2.76, -0.2], long: 3.5 },
  { at: [0, 4.14, 0.2], long: 2.7, turn: TURN },
];

function house(kit, { at, long, turn = 0 }, busy) {
  const [half, end] = [WIDE / 2, long / 2];
  const [glass, look] = pane(busy);
  /** The long wall that can be seen. */
  const side = turn ? -1 : 1;
  kit.group({ at, turn }, () => {
    kit.box('wall', [WIDE, TALL, long]);
    kit.gable('wall', [long, STEEP, WIDE], [0, TALL, 0], { turn: TURN });
    const [out, low, top] = [half + 0.17, TALL - 0.17 * (STEEP / half) + 0.05, TALL + STEEP + 0.05];
    for (const way of [-1, 1]) {
      card(kit, 'roof', [[way * out, low, end + 0.2], [way * out, low, -end - 0.06], [0, top, -end - 0.06], [0, top, end + 0.2]], { shade: way === side ? 1 : 0.94 }, 0.09);
    }
    // A gilt crease and a dormer with its own little fold of card.
    kit.box('brass', [0.12, 0.1, long + 0.26], [0, top - 0.06, 0.07]);
    kit.box(glass, [0.36, 0.39, 0.63], [side * 0.52, 1.08, end * 0.36], look);
    kit.box('wall', [0.49, 0.09, 0.77], [side * 0.53, 1.47, end * 0.36]);
    card(kit, glass, [[-half + 0.16, 0.14, end + 0.01], [half - 0.16, 0.14, end + 0.01], [half - 0.16, TALL, end + 0.01], [0, TALL + STEEP - 0.2, end + 0.01], [-half + 0.16, TALL, end + 0.01]], look);
    kit.box('wall', [0.07, TALL + STEEP - 0.3, 0.07], [0, 0.12, end + 0.03]);
    kit.box('wall', [WIDE - 0.3, 0.07, 0.07], [0, TALL - 0.06, end + 0.03]);
    for (const share of [-0.27, 0.02, 0.31]) kit.box(glass, [0.05, 0.42, 0.5], [side * half, 0.3, share * long], look);
  });
}

// ── A tower of sheets that turns as it rises ─────────────────────────────────────────────────────

const FLOOR = 0.54;
const turned = floor => floor * 0.105 - 0.3;

function sheets(kit, level, busy) {
  const [glass, look] = pane(busy);
  const floors = level * 2;
  kit.box('shade', [3, 0.14, 3]);
  for (let floor = 0; floor < floors; floor++) {
    kit.group({ at: [0, 0.14 + floor * FLOOR, 0], turn: turned(floor) }, () => {
      kit.box(glass, [2.1, FLOOR - 0.1, 2.1], [0, 0, 0], look);
      for (const along of [-1.04, -0.35, 0.35]) {
        kit.box('wall', [0.09, FLOOR - 0.1, 0.09], [along, 0, 1.04]);
        kit.box('wall', [0.09, FLOOR - 0.1, 0.09], [1.04, 0, along]);
      }
      kit.box('brass', [0.1, FLOOR - 0.1, 0.1], [1.04, 0, 1.04]);
      kit.box('wall', [2.75, 0.1, 2.75], [0, FLOOR - 0.1, 0]);
      // One edge of every sheet is painted, so the colour climbs around the tower.
      kit.box('roof', [2.77, 0.13, 0.25], [0, FLOOR - 0.115, 1.26], { shade: 0.74 + floor * 0.07 });
    });
  }
  const top = 0.14 + floors * FLOOR;
  kit.group({ at: [0, top, 0], turn: turned(floors - 1) }, () => {
    kit.box(glass, [1.1, 0.34, 1.1], [-0.35, 0, -0.35], look);
    kit.box('brass', [1.31, 0.08, 1.31], [-0.35, 0.34, -0.35]);
    for (const [x, z, tall] of [[0.75, 0.6, 0.8], [0.2, 0.85, 0.6], [0.85, -0.2, 0.62]]) kit.cone('leaf', [tall * 0.32, tall], [x, 0, z], { sides: 7 });
    if (busy) smoke(kit, [-0.35, 0.4, -0.35]);
  });
}

// ── A house of cards ─────────────────────────────────────────────────────────────────────────────

const [CARD, LEAN, RISE, DEEP] = [0.94, 0.45, 1.16, 1.4];
const STEP = RISE + 0.06;
/** Everything stands on one lattice, so a wider row leaves the cards that are there alone. */
const at = (row, i) => [(i + row / 2 - 1.5) * CARD, row * STEP];

/** Two cards that hold each other up, for every spot from `from` to `to` in the lowest row, and one less in each row above. */
function cards(kit, [from, to], z, busy) {
  const [glass, look] = pane(busy);
  const [front, back] = [z + DEEP / 2, z - DEEP / 2];
  for (let row = 0; row <= to - from; row++) {
    for (let i = from; i <= to - row; i++) {
      const [x, y] = at(row, i);
      const [foot, head] = [side => [x + side * LEAN, y], [x, y + RISE]];
      card(kit, 'wall', [[...foot(-1), front], [...foot(-1), back], [...head, back], [...head, front]], {}, 0.06);
      card(kit, 'wall', [[...foot(1), front], [...foot(1), back], [...head, back], [...head, front]], {}, 0.06);
      // The back of a card has a colour, a white rim and one stamped diamond.
      const [low, high] = [0.13, 0.87].map(share => between([...foot(1), 0], [...head, 0], share).map((n, axis) => n + [0.045, 0.02, 0][axis]));
      card(kit, 'roof', [[low[0], low[1], front - 0.14], [low[0], low[1], back + 0.14], [high[0], high[1], back + 0.14], [high[0], high[1], front - 0.14]], {}, 0.03);
      kit.slab('brass', [[-0.29, 0], [0, 0.2], [0.29, 0], [0, -0.2]], 0.025, [x + LEAN / 2 + 0.07, y + RISE / 2 + 0.03, z], { lean: -Math.atan2(RISE, LEAN) });
      card(kit, glass, [[x - LEAN * 0.84, y + 0.02, front - 0.16], [x + LEAN * 0.84, y + 0.02, front - 0.16], [x, y + RISE * 0.86, front - 0.16]], look, 0.03);
      if (i < to - row) kit.box('wall', [CARD, 0.06, DEEP], [x + CARD / 2, y + RISE, z]);
    }
  }
}

// ── A pinwheel mill, a rolled observatory and a fan theatre ──────────────────────────────────────

const axle = level => 1.48 + 0.64 * level;

/** Tip the whole wheel up towards the viewer, clear of the conical roof. */
function sails(kit, y, draw) {
  kit.group({ at: [0, y, 1.36], tilt: -0.35 }, () => {
    for (let i = 0; i < 4; i++) kit.group({ lean: i * TURN - 0.34 }, () => {
      draw([0, 0, 0], [0, 1.86, 0], [-0.85, 1.12, 0.24]);
    });
  });
}

function mill(kit, level, busy) {
  const [glass, look] = pane(busy);
  const y = axle(level);
  kit.post('wall', [1.27, y, 0.78], [0, 0, 0], { sides: 8 });
  kit.post('roof', [1.32, 0.29], [0, 0, 0], { sides: 8 });
  kit.post(glass, [0.94, 0.53], [0, y - 0.54, 0], { ...look, sides: 8 });
  kit.cone('roof', [1.23, 1.25], [0, y - 0.03, 0], { sides: 8 });
  kit.group({ turn: FRONT }, () => {
    kit.box(glass, [0.57, 1.04, 0.34], [0, 0, 1.11], look);
    kit.post('brass', [0.17, 0.91], [0, y, 0.76], { tilt: TURN });
    sails(kit, y, (hub, tip, fold) => {
      card(kit, 'wall', [hub, tip, fold]);
      card(kit, 'leaf.0', [hub, fold, [-0.09, 0.38, 0.44]]);
      kit.bar('brass', hub, tip, 0.1);
    });
    kit.ball('brass', 0.26, [0, y + 0.1, 1.68], { detail: 0 });
  });
  if (busy) smoke(kit, [0, y + 1.2, 0]);
}

const gallery = level => 0.25 + 0.67 * level;
const telescope = { turn: -0.28, tilt: 0.91 };

function observatory(kit, level, busy) {
  const [glass, look] = pane(busy);
  const y = gallery(level);
  kit.post('cloth', [1.8, 0.25], [0, 0, 0], { sides: 12 });
  for (let i = 0; i < level; i++) {
    kit.post(glass, [1.49, 0.53], [0, gallery(i), 0], { ...look, sides: 12 });
    kit.post('wall', [1.65, 0.14], [0, gallery(i) + 0.53, 0], { sides: 12 });
  }
  for (let i = -1; i <= 4; i++) kit.group({ turn: i * TURN / 3 }, () => kit.box('wall', [0.14, y, 0.2], [0, 0, 1.45]));
  kit.post('brass', [1.8, 0.14], [0, y, 0], { sides: 12 });
  kit.dome('roof', [1.59, 1.47], [0, y + 0.14, 0], { sides: 12 });
  kit.group({ at: [0, y + 0.38, 0], ...telescope }, () => {
    kit.post('lead', [0.39, 1.14, 0.47], [0, 1.03, 0], { sides: 10 });
    kit.post('brass', [0.54, 0.72], [0, 2.12, 0], { sides: 10 });
    kit.post('glass', [0.43, 0.04], [0, 2.84, 0], { sides: 10 });
  });
  if (busy) smoke(kit, [0.72, y + 1.48, 0]);
}

/** A fan of folded card above a glazed lobby. The pencil follows the concertina. */
function pleats(level) {
  const count = 4 + level;
  return Array.from({ length: 2 * count + 1 }, (_, i) => {
    const angle = (i / count - 1) * 1.24;
    return [2.14 * Math.sin(angle), 0.84 + (1.5 + level * 0.49) * Math.cos(angle), i % 2 ? 1.22 : 0.57];
  });
}

function theatre(kit, level, busy) {
  const [glass, look] = pane(busy);
  kit.group({ turn: FRONT - 0.18 }, () => {
    kit.box('roof', [3.84, 0.2, 2.24]);
    kit.box(glass, [3.58, 0.86, 2], [0, 0.2, 0], look);
    for (const x of [-1.7, -0.85, 0, 0.85, 1.7]) kit.box('wall', [0.11, 0.86, 0.13], [x, 0.2, 1]);
    kit.box('brass', [3.9, 0.16, 2.42], [0, 1.06, 0]);
    const rim = pleats(level);
    for (let i = 1; i < rim.length; i++) {
      const [a, b] = [rim[i - 1], rim[i]];
      card(kit, i % 2 ? 'wall' : 'leaf.0', [[0, 1.16, 1.18], a, b]);
      card(kit, 'roof', [[0, 1.16, -1.01], b, a]);
      kit.bar('brass', a, b, 0.09);
    }
    kit.post('brass', [0.38, 0.14], [0, 1.2, 1.19], { tilt: TURN, sides: 10 });
    if (busy) smoke(kit, [0, 2.4 + level * 0.49, 0.74]);
  });
}

export const halls = [
  (kit, level, busy) => {
    HOUSES.slice(0, level).forEach(plan => house(kit, plan, busy));
    const { at: [x, y, z] } = HOUSES[level - 1];
    if (busy) smoke(kit, [x, y + TALL + STEEP, z]);
  },
  sheets,
  (kit, level, busy) => {
    const rows = [[1, 2], [0, 2], [0, 2], [0, 3], [0, 3]][level - 1];
    cards(kit, rows, -0.62, busy);
    if (level >= 3) cards(kit, level >= 5 ? [1, 3] : [1, 2], 0.98, busy);
    if (busy) smoke(kit, [...at(rows[1] - rows[0], rows[0]).map((n, axis) => n + [0, RISE + 0.1][axis]), -0.62]);
  },
  mill, observatory, theatre,
];

// ── Plans ────────────────────────────────────────────────────────────────────────────────────────

/** The pencil that draws it. It goes from point to point and back to the first. */
function drawn(kit, points) {
  const legs = points.map((from, i) => {
    const to = points[(i + 1) % points.length];
    return { from, to, long: Math.hypot(...to.map((n, axis) => n - from[axis])) };
  });
  const whole = legs.reduce((sum, { long }) => sum + long, 0);
  kit.moving({}, hand => {
    hand.group({ tilt: -0.42, lean: -0.42 }, () => pencil(hand, 'planning', 2.3, { glow: 0.5 }));
  }, (hand, t) => {
    let left = (t * 0.55) % whole;
    const leg = legs.find(({ long }) => (left -= long) < 0) ?? legs[0];
    hand.position.set(...between(leg.from, leg.to, 1 + left / leg.long));
  });
}

/** In the same order as the halls. */
export const plans = [
  kit => {
    const [first, , third] = HOUSES;
    kit.ghost('planning', () => [first, third].forEach(plan => house(kit, plan, false)));
    const [half, eave, ridge] = [WIDE / 2, TALL, TALL + STEEP];
    for (const { at: spot, long, turn = 0 } of [first, third]) {
      const [end, side] = [long / 2, turn ? -half : half];
      kit.group({ at: spot, turn }, () => draft(kit,
        [[-half, 0, end], [half, 0, end], [half, eave, end], [0, ridge, end], [-half, eave, end], [-half, 0, end]],
        [[0, ridge, end], [0, ridge, -end], [side, eave, -end], [side, eave, end]],
        [[side, eave, -end], [side, 0, -end], [side, 0, end]]));
    }
    const [x, y, z] = third.at;
    drawn(kit, [[x + 1.85, y, z + half], [x + 1.85, y + eave, z + half], [x + 1.85, y + ridge, z], [x - 1.85, y + ridge, z], [x - 1.85, y + eave, z + half], [x - 1.85, y, z + half]]);
  },
  kit => {
    kit.ghost('planning', () => sheets(kit, 2, false));
    const corner = (floor, x, z) => {
      const [turn, y] = [turned(floor), 0.14 + (floor + 1) * FLOOR];
      return [x * Math.cos(turn) + z * Math.sin(turn), y, z * Math.cos(turn) - x * Math.sin(turn)];
    };
    const edge = floor => [[1.38, 1.38], [1.38, -1.38], [-1.38, -1.38], [-1.38, 1.38]].map(([x, z]) => corner(floor, x, z));
    for (const floor of [0, 1, 2, 3, 4, 5]) draft(kit, [...edge(floor), edge(floor)[0]]);
    for (const i of [0, 1, 3]) draft(kit, [[edge(0)[i][0], 0, edge(0)[i][2]], ...[0, 1, 2, 3, 4, 5].map(floor => edge(floor)[i])]);
    drawn(kit, edge(5));
  },
  kit => {
    kit.ghost('planning', () => cards(kit, [0, 2], -0.4, false));
    const [front, back] = [-0.4 + DEEP / 2, -0.4 - DEEP / 2];
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 3 - row; i++) {
        const [x, y] = at(row, i);
        draft(kit, [[x - LEAN, y, front], [x, y + RISE, front], [x + LEAN, y, front], [x + LEAN, y, back], [x, y + RISE, back], [x, y + RISE, front]]);
        if (i < 2 - row) draft(kit, [[x, y + STEP, front], [x + CARD, y + STEP, front]]);
      }
    }
    const [x, y] = at(2, 0);
    drawn(kit, [[x, y + RISE, front], [x + LEAN, y, front], [x + LEAN, y, back], [x, y + RISE, back]]);
  },
  kit => {
    const y = axle(3);
    kit.ghost('planning', () => mill(kit, 3, false));
    blown(kit, [[1.27, 0], [0.78, y], [0, y + 1.25]], [0, 1], { sides: 8 });
    kit.group({ at: [0, y, 0], turn: FRONT }, () => {
      sails(kit, 0, (hub, tip, fold) => draft(kit, [hub, tip, fold, hub]));
      drawn(kit, [[-1.27, -y, 0], [-0.78, 0, 0], [0, 1.25, 0], [0.78, 0, 0], [1.27, -y, 0]]);
    });
  },
  kit => {
    const y = gallery(3);
    kit.ghost('planning', () => observatory(kit, 3, false));
    blown(kit, [[1.8, 0], [1.8, y], [1.3, y + 1], [0, y + 1.61]], [0, 1], { sides: 12 });
    kit.group({ at: [0, y + 0.38, 0], ...telescope }, () => {
      blown(kit, [[0.39, 1.03], [0.54, 2.84]], [1], { sides: 8 });
      drawn(kit, [[-0.39, 1.03, 0], [-0.54, 2.84, 0], [0.54, 2.84, 0], [0.39, 1.03, 0]]);
    });
  },
  kit => {
    kit.ghost('planning', () => theatre(kit, 3, false));
    kit.group({ turn: FRONT - 0.18 }, () => {
      const rim = pleats(3);
      draft(kit, rim, [[-1.8, 0, 1], [-1.8, 1.14, 1], [1.8, 1.14, 1], [1.8, 0, 1]]);
      for (const tip of rim.filter((_, i) => i % 2 === 0)) draft(kit, [[0, 1.16, 1.18], tip]);
      drawn(kit, rim);
    });
  },
];

/** What is left of any of them: somebody screwed it up. */
export function wreck(kit, level) {
  const size = 0.9 + level * 0.11;
  crumple(kit, 'wall', [-0.1, size * 1.05, -0.2], size * 1.35);
  crumple(kit, 'wall', [1.35, size * 0.46, 0.7], size * 0.62, { shade: 0.96 });
  crumple(kit, 'roof', [-1.35, size * 0.4, 1], size * 0.52);
  crumple(kit, 'wall', [1.2, 0.3, -1.3], 0.42, { shade: 0.94 });
  // Pieces of its roof that stick out or came off.
  for (const [x, y, z, turn, tilt] of [[0.5, size * 1.5, 0.5, 0.7, 0.9], [-0.7, size * 0.9, 0.95, -0.4, 0.5], [0.35, size * 0.5, 1.05, 0.2, 1.2], [1.05, size * 1.1, -0.4, 1.4, 0.7]]) {
    kit.box('roof', [size * 0.95, 0.07, size * 0.7], [x, y, z], { turn, tilt });
  }
  for (const [x, z, turn] of [[2, 1.6, 0.4], [-0.5, 2.1, 1.1], [-2, -0.2, 0.2], [2.1, -0.6, 0.9]]) kit.box(x > 0 ? 'roof' : 'wall', [0.62, 0.05, 0.42], [x, 0, z], { turn, lean: 0.06 });
}
