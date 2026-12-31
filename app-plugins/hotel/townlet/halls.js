// The hotels that runs live in. The crew walks around the building, across its
// forecourt. Only the paving extends to the beds, the lift and the service bell.
import { blown, crate, drawPlanLines as draft, gabled, GLOW, patch, solid } from '/js/townlet-draft.js';
import { both, FRONT, guest, GUESTS, TURN } from './cast.js';
import { boards, inlay, palm, parasol, sofa, star, word } from './lobby.js';

/** The two sides that can be seen, +z and +x, each drawn as if it were the front. */
const sides = (kit, draw) => [0, TURN].forEach((turn, side) => kit.group({ turn }, () => draw(side)));

/** A window in a white frame, with its sill. */
function pane(kit, [x, y, z], [w, h], lit) {
  kit.box('paper', [w + 0.14, h + 0.12, 0.08], [x, y - 0.05, z]);
  kit.window([w, h], [x, y, z + 0.03], { lit: lit && 'light' });
  kit.box('paper', [w + 0.22, 0.08, 0.16], [x, y - 0.1, z + 0.03]);
}

/** A striped awning. Its middle is at [x, y, z], where it meets the wall. */
function awning(kit, [x, y, z], wide, color = 'roof') {
  const count = Math.max(3, Math.round(wide / 0.32) | 1);
  for (let i = 0; i < count; i++) {
    const step = wide / count;
    kit.wedge(i % 2 ? 'paper' : color, [step, 0.3, 0.56], [x + (i - (count - 1) / 2) * step, y, z + 0.28]);
    kit.box(i % 2 ? 'paper' : color, [step, 0.12, 0.05], [x + (i - (count - 1) / 2) * step, y - 0.1, z + 0.55]);
  }
}

// ── The grand hotel: a round tower on its corner, and a tall roof ────────────────────────────────

function grand(kit, level, busy) {
  const half = 1.5;
  const [first, storey] = [1.16, 0.96];
  const top = first + (level - 1) * storey;
  kit.box('stone', [3.3, 0.16, 3.3], [-0.1, 0, -0.1]);
  kit.box('wall', [half * 2, first - 0.16, half * 2], [-0.1, 0.16, -0.1], { shade: 0.96 });
  // The way in is through the tower.
  kit.post('wall', [0.86, first - 0.08], [1.2, 0.08, 1.2], { sides: 10, shade: 1.03 });
  kit.group({ at: [1.2, 0, 1.2], turn: FRONT }, () => {
    kit.box('door', [0.78, 0.82, 0.12], [0, 0.1, 0.8]);
    both(side => kit.box('glass', [0.28, 0.66, 0.06], [side * 0.18, 0.14, 0.86], { lit: busy && 'light' }));
    kit.box('roof', [1.24, 0.14, 0.62], [0, 0.98, 0.9]);
    kit.box('brass', [1.32, 0.07, 0.7], [0, 0.94, 0.9]);
    both(side => kit.bar('brass', [side * 0.54, 0, 1.14], [side * 0.54, 0.96, 1.14], 0.07));
    kit.box('carpet', [0.7, 0.05, 1], [0, 0.02, 1.36]);
  });
  const windows = [[-1.05, -0.3], [0.1, 0.85]];
  sides(kit, side => {
    const middle = side ? 0.42 : -0.68;
    windows[side].forEach(x => pane(kit, [x, 0.3, half - 0.12], [0.5, 0.48], busy));
    awning(kit, [middle, 0.86, half - 0.1], 1.5);
  });
  kit.box('paper', [3.2, 0.1, 3.2], [-0.1, first, -0.1]);
  kit.post('paper', [0.96, 0.12], [1.2, first, 1.2], { sides: 10 });

  for (let floor = 1; floor < level; floor++) {
    const y = first + (floor - 1) * storey;
    kit.box('wall', [half * 2 - 0.1, storey, half * 2 - 0.1], [-0.1, y, -0.1]);
    kit.post('wall', [0.8, storey], [1.2, y, 1.2], { sides: 10, shade: 1.04 });
    sides(kit, side => {
      windows[side].forEach((x, i) => {
        pane(kit, [x, y + 0.34, half - 0.16], [0.4, 0.46], busy);
        if ((floor + i + side) % 3) return;
        // Somebody has flowers on their balcony.
        kit.box('brass', [0.72, 0.07, 0.3], [x, y + 0.16, half]);
        for (let k = 0; k < 4; k++) kit.box(k % 2 ? 'pink' : 'leaf.1', [0.16, 0.13, 0.16], [x - 0.27 + k * 0.18, y + 0.23, half + 0.03]);
      });
    });
    for (const turn of [FRONT - 0.62, FRONT, FRONT + 0.62]) {
      kit.group({ at: [1.2, 0, 1.2], turn }, () => pane(kit, [0, y + 0.34, 0.74], [0.26, 0.46], busy));
    }
    kit.box('paper', [3.06, 0.08, 3.06], [-0.1, y + storey, -0.1]);
    kit.post('paper', [0.88, 0.1], [1.2, y + storey, 1.2], { sides: 10 });
  }

  const steep = level > 2 ? 1.05 : 0.7;
  kit.hip('roof', [3.12, steep, 3.12], [-0.1, top + 0.08, -0.1], { ridge: 0 });
  if (level > 2) {
    sides(kit, side => {
      const x = side ? 0.42 : -0.62;
      kit.box('wall', [0.62, 0.56, 0.6], [x, top + 0.1, half - 0.5]);
      pane(kit, [x, top + 0.24, half - 0.21], [0.32, 0.3], busy);
      kit.box('roof', [0.8, 0.12, 0.8], [x, top + 0.64, half - 0.46], { shade: 1.12 });
    });
  }
  // The tower is higher than the rest, and has a hat of its own.
  kit.post('wall', [0.76, 0.42], [1.2, top + 0.1, 1.2], { sides: 10, shade: 1.04 });
  kit.dome('roof', [0.92, 0.86], [1.2, top + 0.5, 1.2], { sides: 10, detail: 3, shade: 1.08 });
  kit.post('brass', [0.05, 0.5], [1.2, top + 1.3, 1.2], { sides: 6 });
  kit.ball('brass', 0.11, [1.2, top + 1.84, 1.2], { detail: 0 });
}

// ── The dolls' house: rooms that are open in front ───────────────────────────────────────────────

/** What stands in a room, seen from the street. It is 1.4 wide and 0.55 deep. */
const furnished = [
  // Somebody's bed.
  kit => {
    kit.box('wood', [1.16, 0.2, 0.46], [0.02, 0, 0.02]);
    kit.box('paper', [0.3, 0.12, 0.36], [-0.38, 0.2, 0.02]);
    kit.box('cover', [0.8, 0.14, 0.44], [0.19, 0.18, 0.04]);
    kit.box('wood', [0.08, 0.5, 0.48], [-0.58, 0, 0.02]);
  },
  // A sofa, and a picture over it.
  kit => {
    kit.group({ at: [0, 0, -0.02], scale: 0.7 }, () => sofa(kit, 1.5));
    kit.box('brass', [0.44, 0.3, 0.05], [0, 0.52, -0.24]);
  },
  // A lamp, and a plant that needs water.
  kit => {
    kit.box('wood', [0.34, 0.26, 0.3], [0.32, 0, 0]);
    kit.box('leaf.1', [0.28, 0.3, 0.26], [0.32, 0.26, 0]);
    kit.box('livery', [0.44, 0.24, 0.4], [-0.3, 0, 0]);
    kit.box('livery', [0.44, 0.52, 0.12], [-0.3, 0, -0.16], { shade: 1.1 });
  },
  // A bath, with a guest in it.
  kit => {
    kit.box('paper', [1, 0.34, 0.46], [0, 0.03, 0.02]);
    kit.box('azure', [0.88, 0.03, 0.34], [0, 0.36, 0.02]);
    kit.box('skin.0', [0.2, 0.2, 0.2], [-0.24, 0.38, 0]);
    kit.box('hair.0', [0.24, 0.1, 0.24], [-0.24, 0.56, 0]);
    for (const [x, size] of [[0.06, 0.16], [0.22, 0.2], [0.36, 0.14]]) kit.box('paper', [size, size, size], [x, 0.36, 0.06]);
  },
  // Somebody who looks out.
  kit => {
    kit.group({ at: [-0.2, 0, 0.06], scale: 0.76 }, () => guest(kit, kit.pick(GUESTS), kit.pick(['', 'left', 'both'])));
    kit.box('wood', [0.5, 0.3, 0.3], [0.38, 0, -0.04]);
    kit.box('suit', [0.4, 0.28, 0.08], [0.38, 0.32, -0.04]);
    kit.box('glass', [0.32, 0.2, 0.03], [0.38, 0.36, 0.01], { lit: 'azure' });
  },
];

function dollhouse(kit, level, busy) {
  const storey = 1.08;
  const wide = 3.36;
  const first = kit.random(0, 5) | 0;
  kit.box('stone', [wide + 0.12, 0.12, wide + 0.12]);
  for (let floor = 0; floor < level; floor++) {
    const y = 0.12 + floor * storey;
    kit.box('beam', [2.36, storey, 2.36], [0, y, 0]);
    sides(kit, side => {
      [-0.8, 0.8].forEach((x, i) => {
        const room = first + floor * 2 + side + i * 3;
        const glow = { lit: busy && `lamps.${room % 5}` };
        kit.box(`papers.${room % 5}`, [1.54, storey - 0.12, 0.06], [x, y, 1.19], glow);
        // From above you see more of the floor than of the wall, so the light is on both. At the corner two floors overlap.
        kit.box(`papers.${room % 5}`, [1.54, 0.03 + side * 0.004, 0.46], [x, y, 1.44], glow);
        kit.group({ at: [x, y + 0.03, 1.42], scale: [1, 1, 0.8] }, () => furnished[(room * 3 + floor) % 5](kit));
      });
      for (const x of [-1.6, 0]) kit.box('wall', [0.1, storey - 0.12, 0.46], [x, y, 1.42]);
    });
    kit.box('wall', [0.14, storey - 0.12, 0.14], [1.6, y, 1.6]);
    kit.box('wall', [wide, 0.13, wide], [0, y + storey - 0.12, 0], { shade: 1.04 });
  }
  // A garden on the roof.
  const top = 0.13 + level * storey;
  kit.box('leaf.1', [wide - 0.5, 0.05, wide - 0.5], [0, top, 0]);
  sides(kit, () => {
    kit.box('brass', [wide, 0.07, 0.07], [0, top + 0.34, wide / 2 - 0.06]);
    for (let i = 0; i < 5; i++) kit.box('brass', [0.06, 0.34, 0.06], [-1.6 + i * 0.8, top, wide / 2 - 0.06]);
  });
  kit.group({ at: [-0.75, top + 0.04, 0.5] }, () => parasol(kit, 'roof', 1.15));
  if (level > 2) {
    kit.box('roof', [1.15, 0.7, 1], [0.75, top, -0.7]);
    kit.box('paper', [1.3, 0.1, 1.14], [0.75, top + 0.7, -0.7]);
    kit.box('door', [0.36, 0.52, 0.06], [0.75, top, -0.18]);
  }
}

// ── The tower: smooth corners, steps, and its name in lights ─────────────────────────────────────

function deco(kit, level, busy) {
  const step = (wide, y, tall, shade = 1) => kit.box('wall', [wide, tall, wide], [0, y, 0], { round: 0.3, shade });
  const bands = (wide, y) => kit.box('paper', [wide + 0.1, 0.09, wide + 0.1], [0, y, 0], { round: 0.32 });
  // Every floor of a hotel like this one is a band of glass.
  const glass = (wide, y) => sides(kit, () => {
    kit.box('glass', [wide - 0.62, 0.4, 0.06], [0, y, wide / 2], { lit: busy && 'light' });
    for (let i = 1; i < 4; i++) kit.box('paper', [0.06, 0.4, 0.05], [(i / 4 - 0.5) * (wide - 0.62), y, wide / 2 + 0.03]);
    kit.box('roof', [wide - 0.5, 0.07, 0.26], [0, y + 0.44, wide / 2 + 0.06]);
  });
  step(3.3, 0, 1.2, 0.97);
  bands(3.3, 1.2);
  sides(kit, () => {
    kit.box('door', [0.9, 0.8, 0.08], [0, 0, 1.64]);
    both(side => {
      kit.box('glass', [0.36, 0.68, 0.06], [side * 0.21, 0.04, 1.67], { lit: busy && 'light' });
      kit.post('glass', [0.19, 0.06], [side * 1.02, 0.62, 1.64], { tilt: TURN, sides: 10, lit: busy && 'light' });
    });
    kit.box('roof', [1.5, 0.12, 0.6], [0, 0.88, 1.84], { round: 0.05 });
  });
  const plan = [[2.7, 0.94], [2.7, 0.94], [2.1, 0.94], [1.5, 1]];
  let y = 1.29;
  plan.slice(0, level - 1).forEach(([wide, tall], i) => {
    if (i && plan[i - 1][0] !== wide) bands(plan[i - 1][0], y);
    step(wide, y, tall);
    glass(wide, y + 0.26);
    y += tall;
  });
  const wide = level > 1 ? plan[level - 2][0] : 2.7;
  bands(wide, y);
  // Fins that rise over the roof.
  sides(kit, () => {
    const tall = level > 1 ? y + 0.5 : 1.8;
    const z = level > 1 ? wide / 2 : 0.9;
    for (const x of [-0.16, 0.16]) kit.box('paper', [0.1, tall - 1.3 + 0.1, 0.18], [x, 1.29, z + 0.06]);
    kit.box('neon', [0.12, tall - 1.3, 0.16], [0, 1.29, z + 0.08], { lit: 'neon' });
  });
  kit.post('paper', [0.34, 0.3], [0, y, 0], { sides: 10 });
  kit.ball('brass', 0.3, [0, y + 0.52, 0], { lit: busy && 'light' });
  if (level < 3) return;
  // Its name runs down the corner, where the whole street can read it.
  kit.group({ at: [1.42, 1.5, 1.42], turn: FRONT }, () => {
    kit.box('suit', [0.74, 3.1, 0.2], [0, -0.1, 0]);
    kit.box('neon', [0.82, 0.08, 0.26], [0, 3, 0], { lit: 'neon' });
    kit.box('neon', [0.82, 0.08, 0.26], [0, -0.14, 0], { lit: 'neon' });
    kit.group({ at: [0, 2.86, 0.13] }, () => word(kit, 'HOTEL', 'sign', 0.068, { down: true, lit: 'sign' }));
  });
}

// ── The station hotel: the clock is at one end of the platform roof ────────────────────────────

function station(kit, level, busy) {
  const roof = kit.pick(['denim', 'roof.2', 'door']);
  const top = 1.38 + level * 0.76;
  const wing = 1.08 + (level - 1) * 0.49;
  kit.box('wall.4', [3.88, wing, 1.82], [0, 0, -0.26]);
  kit.gable(roof, [4.16, 0.7, 2.1], [0, wing, -0.26]);
  kit.box('brass', [4.22, 0.11, 0.14], [0, wing + 0.66, -0.26]);
  for (let x = -0.12; x < 1.94; x += 0.77) {
    kit.box('enamel', [0.64, wing - 0.1, 0.08], [x, 0, 0.66]);
    kit.box('glass', [0.45, wing - 0.3, 0.06], [x, 0.12, 0.72], { lit: busy && 'light' });
  }
  awning(kit, [0.66, 0.86, 0.7], 2.52, roof);
  kit.box('clay', [1.54, top, 1.58], [-1.16, 0, 0.46]);
  for (let i = 0; i < level; i++) {
    const y = 0.12 + i * 0.76;
    kit.box('paper', [1.62, 0.09, 1.66], [-1.16, y, 0.46]);
    both(side => kit.box('glass', [0.32, 0.48, 0.08], [-1.16 + side * 0.3, y + 0.14, 1.26], { lit: busy && 'light' }));
  }
  kit.box('enamel', [1.62, 1.26, 1.66], [-1.16, top - 1.26, 0.46]);
  kit.box('brass', [1.8, 0.1, 1.82], [-1.16, top, 0.46]);
  kit.hip(roof, [1.88, 1.05, 1.9], [-1.16, top + 0.1, 0.46]);
  kit.box('brass', [0.09, 0.52, 0.09], [-1.16, top + 1, 0.46]);
  kit.group({ at: [-1.16, top - 0.61, 1.3] }, () => {
    kit.post('brass', [0.64, 0.09], [0, 0, 0], { tilt: TURN, sides: 12 });
    kit.post('paper', [0.54, 0.05], [0, 0, 0.09], { tilt: TURN, sides: 12, lit: 'sign' });
    for (const hand of [[-0.28, 0.19, 0.17], [0.22, 0.4, 0.17]]) kit.bar('outline', [0, 0, 0.17], hand, 0.11);
  });
}

// ── The lido: the suites step back from a long pool ─────────────────────────────────────────────

function lido(kit, level, busy) {
  const stripe = kit.pick(['blue', 'roof.2', 'livery']);
  inlay(kit, stripe, 2, [[0, 0, 4.94, 4.7]]);
  inlay(kit, 'paper', 3, [[0, 0, 4.64, 4.4]]);
  for (let i = 0; i < level; i++) {
    const width = 3.74 - i * 0.44, y = 0.08 + i * 0.75, x = i * 0.22;
    kit.box('wall', [width, 0.75, 1.46], [x, y, -0.94]);
    kit.box('enamel', [width - 0.22, 0.52, 0.08], [x, y + 0.12, -0.2]);
    const rooms = Math.round(width / 0.8);
    for (let j = 0; j < rooms; j++) {
      const step = (width - 0.28) / rooms;
      kit.box('glass', [step - 0.1, 0.43, 0.05], [x + (j - (rooms - 1) / 2) * step, y + 0.16, -0.15], { lit: busy && 'light' });
    }
    kit.box('paper', [width + 0.26, 0.14, 1.92], [x, y + 0.64, -0.82]);
    kit.box(stripe, [width + 0.22, 0.1, 0.08], [x, y + 0.59, 0.15]);
  }
  kit.group({ at: [1.06, 0.11 + level * 0.75, -0.78], scale: 0.88 }, () => parasol(kit, stripe, 1.15));
  kit.group({ at: [-1.98, 0, 0.1] }, () => palm(kit, 1.55));
  kit.box('paper', [3.86, 0.09, 1.76], [0.06, 0, 1.03]);
  kit.box('azure', [3.56, 0.04, 1.48], [0.06, 0.08, 1.03], { lit: 'pool' });
  kit.box('pool', [3.35, 0.025, 1.28], [0.06, 0.1, 1.03], { lit: 'blue' });
  for (const [x, z] of [[1, 0.82], [-0.18, 1.23], [-1.12, 0.65]]) kit.box('paper', [0.68, 0.02, 0.07], [x, 0.125, z]);
  kit.ring('livery', [0.32, 0.16], [-0.8, 0.18, 1.24], { sides: 8 });
  both(side => kit.box('paper', [0.2, 0.16, 0.16], [-0.8 + side * 0.32, 0.11, 1.24]));
  kit.box('paper', [0.82, 0.1, 0.34], [1.66, 0.22, 1.34]);
  kit.box(stripe, [0.32, 0.22, 0.34], [1.96, 0, 1.34]);
}

// ── The palm court: a glazed rotunda with a ribbed copper crown ─────────────────────────────────

function rotunda(kit, level, busy) {
  const top = 0.22 + level * 0.84;
  const copper = kit.pick(['roof.2', 'enamel']);
  kit.post('stone', [2, 0.18], [0, 0, 0], { sides: 8 });
  kit.post(copper, [1.58, top], [0, 0, 0], { sides: 8 });
  for (let i = 0; i <= level; i++) kit.post('paper', [1.77, 0.1], [0, 0.12 + i * 0.84, 0], { sides: 8 });
  for (let i = -2; i <= 2; i++) kit.group({ turn: FRONT + i * Math.PI / 4 }, () => {
    kit.box('brass', [0.13, top, 0.16], [0.62, 0.14, 1.51]);
    for (let floor = 0; floor < level; floor++) {
      kit.box('glass', [0.82, 0.54, 0.12], [0, 0.32 + floor * 0.84, 1.55], { lit: busy && 'light' });
    }
    kit.bar('brass', [0, top + 0.14, 1.8], [0, top + 0.82, 1.56], 0.08);
    kit.bar('brass', [0, top + 0.82, 1.56], [0, top + 1.32, 0.9], 0.08);
    kit.bar('brass', [0, top + 1.32, 0.9], [0, top + 1.46, 0.32], 0.08);
  });
  kit.post('brass', [1.9, 0.15], [0, top, 0], { sides: 12 });
  kit.dome(copper, [1.78, 1.34], [0, top + 0.14, 0], { sides: 12, detail: 3, shade: 1.18 });
  kit.post('brass', [0.39, 0.16], [0, top + 1.42, 0], { sides: 8 });
  kit.ball('brass', 0.2, [0, top + 1.75, 0], { detail: 0, lit: 'glim' });
  kit.group({ turn: FRONT }, () => {
    kit.box('door', [0.86, 0.94, 0.16], [0, 0.12, 1.68]);
    awning(kit, [0, 1, 1.7], 1.26, copper);
    both(side => kit.group({ at: [side * 2.14, 0, 0.72] }, () => palm(kit, 1.12)));
  });
}

// ── The cabaret: velvet curtains under a fan of lights ──────────────────────────────────────────

function cabaret(kit, level, busy) {
  const top = 1.44 + level * 0.75;
  const velvet = kit.pick(['door', 'violet']);
  kit.box('denim', [3.48, top, 1.98], [0, 0, -0.28]);
  for (let i = 0; i < level; i++) {
    const y = 1.55 + i * 0.75;
    kit.box('glass', [2.68, 0.44, 0.1], [0, y, 0.74], { lit: busy && 'lamps.0' });
    kit.box('brass', [2.74, 0.07, 0.12], [0, y, 0.8]);
  }
  both(side => {
    for (let i = 0; i < 3; i++) {
      const x = side * (1.4 + i * 0.33), h = top + 0.16 - i * 0.38;
      kit.box(velvet, [0.34, h, 1.72], [x, 0, 0.06]);
      kit.box('brass', [0.34, 0.12, 1.76], [x, h, 0.06]);
      kit.box('neon', [0.1, h - 0.16, 0.06], [x, 0.16, 0.94], { lit: 'neon' });
    }
    kit.box('livery', [0.64, 1.2, 0.18], [side * 0.92, 0, 0.88]);
    kit.box('glass', [0.52, 1.02, 0.08], [side * 0.3, 0.12, 0.8], { lit: busy && 'light' });
  });
  kit.box('brass', [3.2, 0.35, 0.86], [0, 1.12, 1.1]);
  kit.box('livery', [3.1, 0.26, 0.88], [0, 1.17, 1.12]);
  for (let i = -5; i <= 5; i++) kit.box('shade', [0.14, 0.13, 0.06], [i * 0.28, 1.24, 1.58], { lit: 'glim' });
  for (let i = -3; i <= 3; i++) {
    const h = 1.08 - Math.abs(i) * 0.26;
    kit.box(i % 2 ? 'brass' : velvet, [0.38, h, 0.56], [i * 0.38, top, 0.42]);
  }
  star(kit, 'shade', 1.64, [0, top - 0.18, 1.14], { lit: 'sign' });
}

// ── The same buildings as plans ─────────────────────────────────────────────────────────────────

/** They are made of the blue of the floor plan that they stand on. */
const glass = 'blue';
/** Windows on both sides: `across` has where they are for each side, and they are `up` from each of the floors. */
const windows = (kit, floors, out, across, size, up) => sides(kit, side => {
  for (const y of floors) for (const x of across[side]) patch(kit, size, [x, y + up, out]);
});

const plans = {
  grand(kit) {
    const [low, high, back, front] = [0.06, 3.12, -1.6, 1.4];
    const floors = [low, 1.2, 2.16, high];
    kit.box(glass, [3, high, 3], [-0.1, 0, -0.1], { clear: 0.5 });
    kit.hip(glass, [2.9, 1.05, 2.9], [-0.1, high, -0.1], { clear: 0.5 });
    // The tower hides the corner.
    draft(kit, ...floors.flatMap(y => [[[back, y, front], [0.45, y, front]], [[front, y, 0.45], [front, y, back]]]),
      [[back, low, front], [back, high, front], [-0.1, high + 1.05, -0.1], [front, high, back], [front, low, back]],
      [[back, high, front], [back, high, back], [front, high, back]]);
    windows(kit, floors.slice(0, 3), front, [[-1.1, -0.3], [0.3, 1.1]], [0.34, 0.42], 0.32);
    kit.group({ at: [1.2, 0, 1.2] }, () => {
      blown(kit, [...floors.map(y => [0.88, y]), [0.88, 3.6], [0.98, 3.6], [0.84, 4.06], [0.46, 4.38], [0, 4.46]], [0, 1, 2, 3, 5], { glass });
      draft(kit, [[0, 4.46, 0], [0, 5.1, 0]]);
      kit.ball('planning', 0.14, [0, 5.14, 0], { detail: 1, ...GLOW });
      kit.group({ turn: FRONT }, () => {
        patch(kit, [0.42, 0.7], [0, 0.1, 0.88]);
        for (const y of floors.slice(1, 3)) patch(kit, [0.3, 0.42], [0, y + 0.32, 0.86]);
      });
    });
  },
  dollhouse(kit) {
    const [wide, storey, top] = [3.36, 1.08, 3.24];
    for (let i = 0; i < 3; i++) crate(kit, [wide, storey, wide], [0, 0.04 + i * storey, 0], { glass });
    sides(kit, () => draft(kit, [[0, 0, wide / 2], [0, top, wide / 2]]));
    // The parasol on its roof.
    kit.group({ at: [-0.5, top, 0.3] }, () => {
      blown(kit, [[0.98, 0.95], [0, 1.5]], [0], { sides: 8, glass });
      draft(kit, [[0, 0, 0], [0, 0.95, 0]]);
    });
  },
  deco(kit) {
    crate(kit, [3.3, 1.2, 3.3], [0, 0.04, 0], { glass });
    for (const y of [1.24, 2.18]) crate(kit, [2.7, 0.94, 2.7], [0, y, 0], { glass });
    windows(kit, [1.24, 2.18], 1.36, [[-0.86, -0.43, 0, 0.43], [-0.43, 0, 0.43, 0.86]], [0.3, 0.44], 0.26);
    windows(kit, [0.06], 1.66, [[0], [0]], [0.7, 0.76], 0);
    kit.ball('planning', 0.26, [0, 3.4, 0], GLOW);
    // Its name comes first.
    kit.group({ at: [1.42, 1.4, 1.42], turn: FRONT }, () => {
      crate(kit, [0.8, 3.1, 0.2], [0, 0, 0], { glass });
      kit.group({ at: [0, 2.92, 0.13] }, () => word(kit, 'HOTEL', 'planning', 0.068, { down: true, ...GLOW }));
    });
  },
  station(kit) {
    crate(kit, [3.88, 2.06, 1.82], [0, 0.06, -0.26], { glass });
    gabled(kit, [4.16, 0.7, 2.1], [0, 2.12, -0.26], { glass });
    crate(kit, [1.6, 3.6, 1.62], [-1.16, 0.06, 0.46], { glass });
    draft(kit, [[-1.96, 3.66, 1.27], [-1.16, 4.8, 0.46], [-0.36, 3.66, 1.27]], [[-1.16, 4.8, 0.46], [-0.36, 3.66, -0.35]]);
    kit.ring('planning', [0.54, 0.16], [-1.16, 3, 1.32], { tilt: TURN, sides: 12, ...GLOW });
    draft(kit, [[-1.44, 3.19, 1.32], [-1.16, 3, 1.32], [-0.94, 3.4, 1.32]]);
  },
  lido(kit) {
    for (let i = 0; i < 3; i++) crate(kit, [3.94 - i * 0.44, 0.75, 1.92], [i * 0.22, 0.06 + i * 0.75, -0.82], { glass });
    crate(kit, [3.86, 0.16, 1.76], [0.06, 0.06, 1.03], { glass });
    kit.group({ at: [1.06, 2.31, -0.78] }, () => {
      blown(kit, [[0.84, 0.78], [0, 1.1]], [0], { sides: 8, glass });
      draft(kit, [[0, 0, 0], [0, 0.78, 0]]);
    });
  },
  rotunda(kit) {
    blown(kit, [[1.76, 0.14], [1.76, 1], [1.76, 1.86], [1.76, 2.8], [1.26, 3.7], [0.38, 4.16], [0, 4.5]], [0, 1, 2, 3, 5], { sides: 8, glass });
    kit.group({ turn: FRONT }, () => patch(kit, [0.72, 0.9], [0, 0.1, 1.74]));
  },
  cabaret(kit) {
    crate(kit, [3.48, 3.66, 1.98], [0, 0.06, -0.28], { glass });
    crate(kit, [3.2, 0.35, 0.86], [0, 1.12, 1.1], { glass });
    both(side => crate(kit, [0.64, 3, 1.72], [side * 1.9, 0.06, 0.06], { glass }));
    star(kit, 'planning', 1.64, [0, 3.5, 0.86], GLOW);
  },
};

// ── Forecourts ───────────────────────────────────────────────────────────────────────────────────

// The centre of a room lies 0.8 beyond the hall on both axes. Work in room
// coordinates so that the carpet can reach the front corner without spilling over.
function drive(kit) {
  kit.post('inlay', [3.94, 0.027], [0, 0, 0], { sides: 12 });
  kit.post('door', [3.78, 0.03], [0, 0, 0], { sides: 12 });
  kit.post('tile', [3.28, 0.033], [0, 0, 0], { sides: 12 });
  kit.group({ turn: FRONT }, () => {
    inlay(kit, 'inlay', 3, [[0, 2.7, 1.28, 5.4]]);
    inlay(kit, 'carpet', 4, [[0, 2.7, 1.05, 5.4]]);
    both(side => {
      kit.box('leaf.2', [0.5, 0.35, 0.98], [side * 1.4, 0, 0.18]);
      for (let i = 0; i < 3; i++) kit.box(i ? 'pink' : 'paper', [0.3, 0.14, 0.24], [side * 1.4, 0.35, -0.12 + i * 0.3]);
    });
  });
}

function lawn(kit) {
  inlay(kit, 'leaf.0', 0, [[-1.2, 0, 4.8, 7.2], [2.4, -1.2, 2.4, 4.8]]);
  inlay(kit, 'leaf.1', 1, [-3, -0.6, 1.8].map(x => [x, x > 0 ? -1.2 : 0, 1.2, x > 0 ? 4.8 : 7.2]));
  inlay(kit, 'path', 2, [1.6, 2.4, 3.2, 4].flatMap(at => [[-0.6, at, 1, 0.58], [at, -0.6, 0.58, 1]]));
  for (const turn of [0, TURN]) kit.group({ at: [-0.8, 0, -0.8], turn }, () => {
    kit.box('paper', [1.42, 0.28, 0.44], [turn ? 0.9 : -0.9, 0, 1.96]);
    kit.box('leaf.2', [1.36, 0.26, 0.36], [turn ? 0.9 : -0.9, 0.28, 1.96]);
  });
}

function promenade(kit) {
  // The stripes lead to the two sets of doors under the fins.
  const stripe = width => [[-0.8, 0.8, width, 7], [2.1, -0.8, 4.4, width]];
  inlay(kit, 'suit', 0, stripe(3.8));
  inlay(kit, 'paper', 1, stripe(3.2));
  inlay(kit, 'suit', 2, stripe(2.7));
  inlay(kit, 'roof', 3, stripe(1.78));
  inlay(kit, 'inlay', 4, [1.4, 2.4, 3.4].flatMap(at => [[-0.8, at, 0.35, 0.35], [at, -0.8, 0.35, 0.35]]));
}

function platform(kit) {
  kit.group({ turn: FRONT }, () => {
    boards(kit, 0, -0.46, 6.8, 4.1);
    inlay(kit, 'denim', 2, [[0, 1.9, 6.8, 1.5]]);
    inlay(kit, 'wood', 3, Array.from({ length: 11 }, (_, i) => [(i - 5) * 0.62, 1.9, 0.28, 1.24]));
    inlay(kit, 'inlay', 4, [1.48, 2.32].map(z => [0, z, 6.8, 0.14]));
  });
}

function terrace(kit) {
  if (kit.chance(0.5)) boards(kit, 0, -0.6, 7.2, 6);
  else {
    inlay(kit, 'leaf.1', 0, [[-0.6, -0.6, 7.2, 7.2]]);
    inlay(kit, 'path', 1, [[-0.6, 2.4, 7.2, 0.62], [2.4, -0.6, 0.62, 7.2]]);
  }
}

function pools(kit) {
  const ponds = size => [[-2.7, 0.9, size, size + 2.4], [0.9, -2.7, size + 2.4, size]];
  inlay(kit, 'leaf.0', 0, [[-0.6, -0.6, 7.2, 7.2]]);
  inlay(kit, 'paper', 1, ponds(2.35));
  inlay(kit, 'pool', 2, ponds(1.94), { lit: 'blue' });
  inlay(kit, 'paper', 3, [[-2.88, 1.9, 0.72, 0.1], [-3, 1.64, 0.38, 0.1], [2, -2.9, 0.1, 0.76], [1.74, -3, 0.1, 0.44]]);
  kit.group({ turn: FRONT }, () => inlay(kit, 'path', 4, [[0, 2.32, 1.58, 4.64]]));
}

function aisle(kit) {
  kit.group({ turn: FRONT }, () => {
    inlay(kit, 'suit', 0, [[0, -0.42, 6.84, 4.4], [0, 2.46, 4.8, 1.36]]);
    inlay(kit, 'brass', 1, [[0, 2.2, 2.14, 5.6]]);
    inlay(kit, 'carpet', 2, [[0, 2.2, 1.8, 5.6]]);
    inlay(kit, 'inlay', 3, [-1.65, 1.65].flatMap(x => [0.46, 1.42, 2.38].map(z => [x, z, 0.44, 0.44])));
  });
}

// Hotels with the same entrances can share forecourts.
const wings = [
  [
    { build: grand, plan: plans.grand, courts: [drive, pools] },
    { build: station, plan: plans.station, courts: [platform], turn: FRONT },
    { build: cabaret, plan: plans.cabaret, courts: [aisle], turn: FRONT },
  ],
  [
    { build: dollhouse, plan: plans.dollhouse, courts: [lawn, promenade] },
    { build: lido, plan: plans.lido, courts: [terrace], turn: TURN / 4 },
  ],
  [
    { build: deco, plan: plans.deco, courts: [promenade, lawn] },
    { build: rotunda, plan: plans.rotunda, courts: [pools, drive] },
  ],
];

export function hall(kit, { level, busy, state }, miniature = false) {
  // Townlet seeds the hall from the run, but the ground from its position.
  // Choose the building and its paving together, before level or state matters.
  const wing = kit.pick(wings);
  const { build, plan, courts, turn } = kit.pick(wing);
  const draw = () => {
    if (state === 'planning') return solid(kit, plan);
    kit.shade([5, 5], [0.2, 0.05, 0.2], 0.4);
    build(kit, level, busy);
  };
  if (!miniature && state !== 'planning') kit.group({ at: [0.8, 0, 0.8] }, () => kit.pick(courts)(kit));
  // Reflect across the diagonal so both versions still face the viewer.
  if (turn) kit.group(kit.chance(0.5) ? { turn: TURN - turn, scale: [-1, 1, 1] } : { turn }, draw);
  else draw();
  if (!busy || state === 'planning') return;
  kit.light('light', 4.6, [0.5, 1, 2.6], { strength: 0.8, day: 0 });
  kit.light('light', 4.2, [2.6, 1, 0.2], { strength: 0.7, day: 0 });
}
