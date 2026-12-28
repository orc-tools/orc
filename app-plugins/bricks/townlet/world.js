// Bricks: a toy town on square baseplates, with streets between them. In the
// middle of it Gary piles up a golden brick for everything that merged today.
import { solid } from '/js/townlet-draft.js';
import { FRONT, PLATE, round, studs, TURN, walls } from './bricks.js';
import { gary, gold, home, worker } from './folk.js';
import { halls, plans, snapped } from './halls.js';
import { large, small } from './nature.js';
import { onShow } from './sets.js';
import { bunting, deskLamp, flag, ruin, signal, site, tower, works } from './states.js';
import { cars, lorry, STREET } from './traffic.js';

/** From the middle of one street to the middle of the next. */
const PITCH = 11.5;

/** A street lamp, black with a blue plate, as in the workshop. */
function lamp(kit, [x, z]) {
  kit.box('slate', [0.5, 0.14, 0.5], [x, 0, z]);
  kit.post('black', [0.065, 1.8], [x, 0.1, z], { sides: 6 });
  kit.box('blue', [0.46, 0.08, 0.14], [x, 1.46, z]);
  kit.post('ivory', [0.15, 0.28], [x, 1.86, z], { sides: 8, lit: 'light' });
  kit.post('black', [0.21, 0.09], [x, 2.14, z], { sides: 8 });
  kit.light('light', 2.7, [x, 1.9, z], { strength: 0.62, halo: 0.8, day: 0 });
}

function street(kit) {
  // The street runs past all four sides, half of it on this plate and half on the next.
  kit.box('road', [PITCH, 0.06, PITCH], [0, STREET - 0.06, 0]);
  for (const side of [0, 1, 2, 3]) {
    kit.group({ turn: side * TURN }, () => {
      for (let i = -3; i <= 3; i++) kit.box('white', [0.62, 0.012, 0.05], [i * 1.3, STREET, PITCH / 2 - 0.03]);
    });
  }
}

function baseplate(kit, { wild }) {
  // The course of bricks under the plate ends right below it. The earth inside stays while one plate makes way for the next, so the trees never hang in the air.
  kit.group({ at: [-4.8, -4 * PLATE, -4.8] }, () => walls(kit, [wild ? 'soil' : 'slate'], [16, 16], [0, 0, 0], [], 'soil'));
  kit.box(wild ? 'lawn' : 'ground', [9.6, PLATE, 9.6], [0, -PLATE, 0]);
  lamp(kit, [4.5, -4.5]);
  if (wild) {
    studs(kit, 'lawn', [16, 16], [-8, 0, -8], { shade: 1.05 });
    return;
  }
  const inside = (i, j) => i > 1 && j > 1 && i < 14 && j < 14;
  studs(kit, 'ground', [16, 16], [-8, 0, -8], { name: 'verge', keep: (i, j) => !inside(i, j), shade: 1.05 });
  for (let i = 0; i < 9; i++) kit.box('path', [2.4, 0.05, 2.4], [(i % 3) * 2.4 - 2.4, 0, Math.floor(i / 3) * 2.4 - 2.4]);
}

export const agents = {
  underlay: street,
  ground: baseplate,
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
  look: { edges: { color: 'seam', width: 1.1, strength: 0.3 }, clouds: 0.5 },
  day: {
    ground: '#b4bac1', lawn: ['#58a84c', '#4f9d47', '#67b355'], meadow: '#6cba58', soil: '#8a5a3a', sand: '#e3cf9f', path: '#d5d8da',
    water: '#d9c3a0', shallow: '#cbb28b', deep: '#c7ab82', foam: '#ffffff', haze: '#e8dcc6',
    leaf: ['#2f8f46', '#3aa050', '#277c3c'], trunk: '#7a4526', flower: ['#ff7fa8', '#ffffff', '#ffd23e'],
    accent: '#f7bd1c', glass: '#5f86a8', metal: '#a3abb3',
    skin: ['#93b23c', '#86a838', '#a2bd4b'], crew: ['#e5392c', '#2f7fe6', '#ffc928', '#35a857', '#f58ab4', '#8f5fd6'],
    helmet: '#f7bd1c', vest: '#ff7a1f', smoke: '#f1f2f2', light: '#ffc862',
    // The yellow of the theme is close to the orange of a run that needs you, so a plan has a clearer one, by night too
    planning: '#ffe14d',
    // The colours that bricks come in
    red: '#d42a1f', blue: '#1b62c4', yellow: '#f7bd1c', green: '#2a9147', white: '#f3f1ea', black: '#20262f', grey: '#a3abb3', slate: '#68717c', brown: '#7a4526',
    azure: '#4fb0d8', coral: '#e8735a', lilac: '#a98cd0', orange: '#f58220', gold: '#f2b51d', prompt: '#25d0dc', ivory: '#f6f1dc',
    // Of its own
    road: '#636b75', seam: '#1b2431', pond: '#3f9fd8', print: '#1f5fae', printed: '#dcecff', hair: '#a4481f', brow: '#3c4a1e',
  },
  night: {
    light: '#ffc060', planning: '#ffe14d',
    lawn: ['#1d4a45', '#1a4340', '#21524a'], meadow: '#265a4e', leaf: ['#1c5147', '#215a4c', '#184840'], ground: '#46546f', path: '#56637f', road: '#252f45', slate: '#2e3a52', grey: '#4c5a76',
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
        kit.box('path', [1.32, PLATE, long], [0, y, z]);
        for (const side of [-1, 1]) kit.box('grey', [0.24, PLATE * 2, long], [side * 0.72, y, z]);
      });
    },

    wild(kit, { room }) {
      kit.pick(room > 1.6 ? large : small)(kit);
    },

    landmark(kit, { done }) {
      kit.post('slate', [2.62, 0.14], [0, 0, 0], { sides: 20 });
      kit.post('path', [2.5, 0.24], [0, 0, 0], { sides: 20 });
      kit.shade([4.6, 4.6], [0, 0.27, 0], 0.25);
      kit.group({ at: [0, PLATE, 0], turn: FRONT }, () => {
        kit.group({ at: [-0.8, 0, -0.35], turn: 0.2 }, () => gary(kit));
        kit.group({ at: [0, 0, 0.1] }, () => gold(kit, done));
        kit.group({ at: [2.2, 0, -0.75], turn: Math.PI - 0.9, scale: 1.7 }, () => deskLamp(kit));
        kit.light('light', 4.8, [0.3, 1, 1], { strength: 1.1, day: 0.05 });
        kit.light('light', 2, [1.6, 2.2, -0.5], { strength: 0.5, halo: 1.6, day: 0 });
      });
    },

    keepsake(kit, { index }) {
      onShow(kit, index);
    },

    hall(kit, { level, busy, state }) {
      const kind = kit.pick([0, 1, 2]);
      if (state === 'planning') return solid(kit, () => snapped(kit, plans[kind]));
      kit.shade([5.2, 5.2], [-0.1, 0.07, -0.1], 0.35);
      snapped(kit, () => halls[kind](kit, level, busy));
      if (!busy) return;
      kit.light('light', 4.6, [0.4, 1, 2.9], { strength: 0.85, day: 0 });
      kit.light('light', 4.2, [2.9, 1, 0.2], { strength: 0.75, day: 0 });
    },

    site, works, tower, signal, bunting, flag, ruin, home,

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
