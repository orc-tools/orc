// Bricks: a toy town on square baseplates, with streets between them. In the
// middle of it Gary piles up a golden brick for everything that merged today.
import { solid } from '/js/townlet-draft.js';
import { block, brick, FRONT, PLATE, round, studs, TURN, upright } from './bricks.js';
import { gary, gold, home, worker } from './folk.js';
import { halls, snapped } from './halls.js';
import { large, small } from './nature.js';
import { onShow } from './sets.js';
import { bunting, deskLamp, flag, ruin, signal, site, tower, works } from './states.js';
import { cars, lorry, STREET } from './traffic.js';

/** From the middle of one street to the middle of the next. */
const PITCH = 11.5;

/** A milk-glass lantern under a blue enamel cap. */
function lamp(kit, [x, z]) {
  kit.box('black', [0.5, 0.18, 0.5], [x, 0, z]);
  kit.post('blue', [0.19, 0.32, 0.12], [x, 0.18, z]);
  kit.post('black', [0.08, 1.22], [x, 0.5, z]);
  kit.post('gold', [0.13, 0.12, 0.2], [x, 1.72, z]);
  kit.post('ivory', [0.16, 0.36, 0.23], [x, 1.84, z], { lit: 'light' });
  kit.post('blue', [0.32, 0.18, 0.12], [x, 2.2, z]);
  kit.post('gold', [0.09, 0.1], [x, 2.38, z]);
  kit.light('light', 3.4, [x, 2, z], { strength: 0.73, halo: 0.94, day: 0 });
}

function street(kit) {
  // The street runs past all four sides, half of it on this plate and half on the next.
  kit.box('road', [PITCH, 0.06, PITCH], [0, STREET - 0.06, 0]);
  for (const side of [0, 1, 2, 3]) {
    kit.group({ turn: side * TURN }, () => {
      for (let i = -2; i <= 2; i++) kit.box('white', [0.72, 0.012, 0.055], [i * 1.4, STREET, PITCH / 2 - 0.028]);
      // Opposite plates draw matching halves of the crossing by the lantern.
      for (const offset of [0.21, 0.63]) kit.box('white', [0.8, 0.012, 0.21], [side < 2 ? 4.1 : -4.1, STREET, PITCH / 2 - offset]);
    });
  }
}

function baseplate(kit, { wild }) {
  const color = wild ? 'lawn' : 'ground';
  kit.box(color, [9.6, PLATE, 9.6], [0, -PLATE, 0]);
  // Only the rim shows below the plate. Leave the middle hollow rather than
  // drawing two more layers under the whole town. Each side owns one corner.
  for (const side of [0, 1, 2, 3]) kit.group({ turn: side * TURN }, () => {
    kit.box('black', [9, 2 * PLATE, 0.5], [-0.25, -4 * PLATE, 4.5]);
    kit.box(wild ? 'soil' : 'slate', [9, PLATE, 0.6], [-0.3, -2 * PLATE, 4.5]);
    for (let i = -2; i <= 2; i++) {
      kit.box(wild ? 'meadow' : 'kerb', [1.77, 0.08, 0.59], [i * 1.8 - 0.3, 0, 4.5], { shade: i % 2 ? 0.92 : 1 });
    }
  });
  lamp(kit, [4.5, -4.5]);
  // Empty plates have room for a winding walk, a striped green or a sandy
  // clearing. Leave off the studs under paving, including in the town.
  const name = wild ? kit.pick(['walk', 'green', 'park', 'park', 'sand']) : 'verge';
  let keep;
  if (name === 'verge') {
    keep = (i, j) => i === 0 || j === 0 || i === 13 || j === 13;
    for (let i = 0; i < 9; i++) kit.box('path', [2.37, 0.02, 2.37], [(i % 3) * 2.4 - 2.4, 0, Math.floor(i / 3) * 2.4 - 2.4], { shade: i % 2 ? 1 : 0.94 });
  } else if (name === 'walk') {
    const bend = [2, 3, 4, 4, 4, 3, 2];
    for (const [i, z] of bend.entries()) block(kit, 'sand', [1.9, 0.18, 1.9], [2 * i - 7, 0, z], { shade: i % 2 ? 1 : 0.92 });
    keep = (i, j) => j < 7 + bend[i >> 1] || j >= 9 + bend[i >> 1];
  } else if (name === 'green') {
    for (const x of [-5, -1, 3]) block(kit, 'meadow', [2, 0.1, 14], [x, 0, -7]);
  } else if (name === 'sand') {
    kit.post('sand', [3.12, 0.04], [0, 0, 0], { sides: 16 });
    keep = (i, j) => Math.hypot(i - 6.5, j - 6.5) > 5.4;
  }
  studs(kit, color, [14, 14], [-7, 0, -7], { name, keep, shade: 1.08 });
}

// Ground is seeded by map position. Pick the set and its yard here instead,
// from the run, before its state, crew or level can affect the drawing.
function hall(kit, { level, busy, state }, miniature = false) {
  const family = kit.pick(halls);
  const set = miniature ? family[0] : kit.pick(family);
  if (state === 'planning') return solid(kit, () => snapped(kit, set.plan));
  if (!miniature) snapped(kit, set.yard);
  kit.shade([5.2, 5.2], [-0.1, 0.07, -0.1], 0.35);
  snapped(kit, () => set.build(kit, level, busy));
  if (!busy) return;
  kit.light('light', 4.6, [0.4, 1, 2.9], { strength: 0.85, day: 0 });
  kit.light('light', 4.2, [2.9, 1, 0.2], { strength: 0.75, day: 0 });
}

export const agents = {
  underlay: street,
  ground: baseplate,
  hall: (kit, place) => hall(kit, place, true),
  scale: 1.13,
  monument: 1.12,
  night: { water: '#172134' },
  landmark(kit) {
    kit.group({ at: [-1.2, 0, -.6] }, () => gold(kit, 24));
    kit.group({ at: [1.54, 0, 1.12], turn: FRONT }, () => gary(kit));
    kit.light('light', 4.8, [0, 3, 1.3], { strength: 1.1, day: .08 });
  },
  backdrop: time => `url("${new URL(`../workshop-${time}.webp`, import.meta.url)}") center top / cover no-repeat`,
  verge(kit) {
    lamp(kit, [-4.5, 3.9]);
    kit.group({ at: [3.4, 0, 1.6], turn: FRONT }, () => gold(kit, 5));
  },
};

export default {
  shape: 'square',
  around: 'land',
  air: { day: 'none', night: 'sparks' },
  light: { from: [-0.56, 0.82, 0.53], sun: 1.14, sky: 1.08 },
  look: { edges: { color: 'seam', width: 1, strength: 0.24 }, clouds: 0.38 },
  day: {
    ground: '#91a6b8', lawn: ['#6bb55a', '#57ab60', '#85bf57'], meadow: '#91ca65', soil: '#b27948', sand: '#e3cf9f', path: '#e3dfd2', kerb: '#c9d4df',
    water: '#dcb380', shallow: '#b4875e', deep: '#ae7252', foam: '#ffffff', haze: '#fce3c3',
    leaf: ['#128563', '#2da968', '#186958'], crown: ['#58b13f', '#30a75d', '#88c642', '#f18382'], trunk: '#7a4526', flower: ['#ff7fa8', '#ffffff', '#ffd23e'],
    accent: '#f7bd1c', glass: '#3587ad', metal: '#a3abb3',
    skin: ['#93b23c', '#86a838', '#a2bd4b'], crew: ['#e5392c', '#2f7fe6', '#ffc928', '#35a857', '#f58ab4', '#8f5fd6'],
    helmet: '#f7bd1c', vest: '#ff7a1f', smoke: '#f1f2f2', light: '#ffc862',
    // The yellow of the theme is close to the orange of a run that needs you, so a plan has a clearer one, by night too
    planning: '#ffe14d',
    // The colours that bricks come in
    red: '#d42a1f', blue: '#1b62c4', yellow: '#f7bd1c', green: '#2a9147', white: '#f3f1ea', black: '#20262f', grey: '#a3abb3', slate: '#68717c', brown: '#7a4526',
    azure: '#4fb0d8', coral: '#e8735a', lilac: '#a98cd0', orange: '#f58220', gold: '#f2b51d', prompt: '#25d0dc', ivory: '#f6f1dc',
    // Of its own
    road: '#445266', seam: '#1b2431', pond: '#25b6cf', print: '#1f5fae', printed: '#dcecff', hair: '#a4481f', brow: '#3c4a1e',
  },
  night: {
    light: '#ffc060', planning: '#ffe14d',
    water: '#222b48', shallow: '#19243d', deep: '#141b33', haze: '#435581',
    lawn: ['#246155', '#1c5556', '#32695a'], meadow: '#3c8067', leaf: ['#176761', '#229070', '#145058'], crown: ['#478b51', '#318666', '#689f59', '#ba6384'],
    ground: '#42516f', path: '#606e8c', kerb: '#7287a3', road: '#1c2841', slate: '#304369', grey: '#546a8d', pond: '#117aab',
    red: '#b93c42', blue: '#255cab', yellow: '#dda12b', white: '#99abd1', gold: '#f5ad29',
  },
  parts: {
    ground(kit, plot) {
      street(kit);
      baseplate(kit, plot);
    },

    bridge(kit, { length }) {
      const long = (length + 1.2) / 5;
      [0, 1, 2, 1, 0].forEach((up, i) => {
        const [y, z] = [up * PLATE, -0.6 + (i + 0.5) * long];
        kit.box('ivory', [1.2, PLATE, long], [0, y, z]);
        for (const x of [-0.75, 0.75]) {
          kit.box('blue', [0.3, PLATE * 2, long], [x, y, z]);
          if (i % 2 === 0) kit.post('gold', [0.13, 0.12], [x, y + PLATE * 2, z], { lit: 'light' });
        }
      });
    },

    wild(kit, { room }) {
      kit.pick(room > 1.6 ? large : small)(kit);
    },

    landmark(kit, { done }) {
      // The marquee stands behind the last two of the nine keepsakes.
      kit.group({ at: [-1.8, 0, -1.8], turn: FRONT }, () => {
        const radius = 3.12;
        for (const x of [-radius, radius]) {
          kit.box('blue', [0.96, 0.36, 0.96], [x, 0, 0]);
          kit.box('ivory', [0.6, 1.08, 0.6], [x, 0.36, 0]);
          kit.box('gold', [0.8, PLATE, 0.8], [x, 1.44, 0]);
        }
        const step = Math.PI / 13;
        const [inner, outer] = [radius - 0.36, radius + 0.36];
        const [a, b] = [inner, outer].map(r => r * Math.tan(step / 2));
        const wedge = [[-a, inner], [a, inner], [b, outer], [-b, outer]];
        for (let i = -6; i <= 6; i++) kit.group({ at: [0, 1.68, 0], lean: i * step }, () => {
          upright(kit, 'blue', wedge, 0.6, [0, 0, -0.3], { shade: i % 2 ? 1.2 : 1 });
          kit.post('gold', [0.16, 0.1], [0, radius, 0.3], { tilt: TURN, lit: 'light' });
        });
        brick(kit, 'gold', [2, 2, 1], [-1, (1.68 + outer) / PLATE, -0.5]);
      });
      kit.post('blue', [2.62, 0.2], [0, 0, 0], { sides: 24 });
      kit.post('gold', [2.6, 0.1], [0, 0.2, 0], { sides: 24 });
      kit.post('ivory', [2.56, 0.18], [0, 0.3, 0], { sides: 24 });
      kit.shade([4.6, 4.6], [0, 0.5, 0], 0.25);
      kit.group({ at: [0, 2 * PLATE, 0], turn: FRONT }, () => {
        kit.group({ at: [-1.05, 0, -0.35], turn: 0.2 }, () => gary(kit));
        kit.group({ at: [-0.16, 0, 0.04] }, () => gold(kit, done));
        kit.group({ at: [1.88, 0, -0.74], turn: Math.PI - 1.15, scale: 1.5 }, () => deskLamp(kit));
        kit.light('light', 4.8, [-0.45, 2.1, 0.8], { strength: 1, day: 0.06 });
        kit.light('light', 2, [1.7, 2, -0.5], { strength: 0.5, halo: 1.4, day: 0 });
      });
    },

    keepsake(kit, { index }) {
      onShow(kit, index);
    },

    hall, site, works, tower, signal, bunting, flag, ruin, home,

    worker(kit, { role, index }) {
      worker(kit, role, index);
    },

    wagon(kit, { cargo }) {
      lorry(kit, () => {
        if (cargo === 'keepsake') kit.group({ scale: 0.95 }, () => onShow(kit, 0));
        else if (cargo === 'rubble') {
          for (let i = 0; i < 10; i++) {
            const color = ['red', 'white', 'blue', 'yellow', 'grey'][i % 5];
            kit.group({ at: [kit.random(-0.26, 0.26), i > 5 ? 0.26 : 0.02, kit.random(-0.68, 0.68)], turn: i * 1.9, tilt: kit.random(-0.4, 0.4), scale: 0.62 }, () => round(kit, color, [0.7, 3], [0, 0, 0], { sides: 4 }));
          }
        } else for (const [x, z] of [[-0.24, -0.4], [0.22, 0.1], [-0.18, 0.5]]) kit.cone('vest', [0.17, 0.42], [x, 0, z], { sides: 8 });
      });
    },

    roamer(kit, { index }) {
      cars[index % cars.length](kit);
    },
  },
};
