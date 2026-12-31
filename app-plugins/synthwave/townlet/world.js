// Synthwave: a night city on the grid. Roads run between its blocks, and the
// neon around every block has the colour of what its run is doing. In the
// middle the band plays before a sun that never quite goes down.
import { bot, cleaner, keytar, orc } from './cast.js';
import { cassette, keys, meter, speaker } from './gear.js';
import { halls, plan } from './halls.js';
import { band, both, flat, forecourt, FRONT, lines, record, spot, STREET, sun, tube, TURN } from './neon.js';
import { bunting, flag, rim, ruin, signal, site, tower, works } from './states.js';
import { arcade, bike, car, pickup } from './street.js';
import { palm, wild } from './wild.js';

/** How far it is from the middle of one block to the next, and how wide a block is. */
const [PITCH, BLOCK] = [11.5, 9.6];

/** The grid out there, each time further and fainter, and the one on the land where nobody lives. */
const FAR = [1, 2, 3].map(step => lines((PITCH / 2) * step, PITCH / 7, 0.07));
const NEAR = [...lines(BLOCK / 2, BLOCK / 6, 0.07), band(-0.09, 0.09)];
const SEAMS = lines(BLOCK / 2, BLOCK / 4, 0.05);

/** The streets around a block, as wide as half a street and a little under the block, and half of the line in their middle. It ends before the crossings, where Old Town has its name. */
const [HALF, WAY] = [(PITCH - BLOCK) / 2 + 0.5, (PITCH + BLOCK) / 4 - 0.25];
const ASPHALT = flat([[WAY, 0, HALF, PITCH], [-WAY, 0, HALF, PITCH], [0, WAY, PITCH, HALF], [0, -WAY, PITCH, HALF]]);
const KERB = band(0.02, 0.13);
const DASHES = flat([-2.7, -0.9, 0.9, 2.7].flatMap(at => [
  [PITCH / 2 - 0.03, at, 0.06, 0.8], [-PITCH / 2 + 0.03, at, 0.06, 0.8], [at, PITCH / 2 - 0.03, 0.8, 0.06], [at, -PITCH / 2 + 0.03, 0.8, 0.06],
]));

/** Those who are only passing by, in the order in which they come. */
const TRAFFIC = [
  kit => car(kit, 'chrome', 'pink'),
  kit => bike(kit, 'cyan'),
  kit => car(kit, 'tail', 'yellow'),
  kit => car(kit, 'jet', 'tail'),
  kit => bike(kit, 'pink'),
];

function streets(kit) {
  // The grid runs on for a while where the city ends.
  FAR.forEach(([across, back], i) => {
    kit.mesh(`across.${i}`, across, [0, STREET + 0.02 - i * 0.004, 0], { lit: `pinkish.${i}` });
    kit.mesh(`back.${i}`, back, [0, STREET + 0.021 - i * 0.004, 0], { lit: `bluish.${i}` });
  });
  kit.mesh('road', ASPHALT, [0, STREET + 0.03, 0]);
  kit.mesh('lane', DASHES, [0, STREET + 0.04, 0], { lit: 'lane' });
}

function cityBlock(kit, { wild: empty }) {
  kit.mesh('kerb', KERB, [0, STREET + 0.045, 0], { lit: 'pinkish.1' });
  kit.tile('side', 0.8, STREET);
  kit.tile(empty ? 'floor' : 'ground', 0.12, -0.12, { grow: 0.03 });
  const [across, back, edge] = empty ? NEAR : SEAMS;
  kit.mesh(empty ? 'across.0' : 'seam', across, [0, 0.01, 0], { lit: empty && 'pinkish.0' });
  kit.mesh(empty ? 'back.0' : 'seam', back, [0, 0.012, 0], { lit: empty && 'bluish.0' });
  if (empty) kit.mesh('back.0', edge, [0, 0.014, 0], { lit: 'bluish.0' });
}

function hall(kit, { level, busy, state }, miniature = false) {
  // Townlet seeds the hall by run, but the ground by map position. Pick the whole
  // venue here, before the level, crew or state can change the stream of choices.
  const family = kit.pick(halls);
  const [build, sketch] = miniature ? family[0] : kit.pick(family);
  const tint = miniature ? 'pink' : kit.pick(['cyan', 'pink', 'disc.2', 'violet']);
  const side = kit.pick([-1, 1]);
  if (state === 'planning') plan(kit, drawing => sketch(drawing, side));
  else {
    build(kit, level, busy, tint, side);
    rim(kit, state);
    kit.shade([5.2, 5.2], [0.2, 0.02, 0.2], 0.4);
    if (busy) {
      kit.light(tint, 4.4, [0.4, 1, 2.8], { strength: 0.42, day: 0 });
      kit.light('violet', 4.4, [2.8, 1, 0.4], { strength: 0.5, day: 0 });
    }
  }
  if (!miniature) forecourt(kit, tint, busy);
}

export const agents = {
  underlay: streets,
  ground: cityBlock,
  hall: (kit, place) => hall(kit, place, true),
  scale: 1.16,
  monument: 1.07,
  backdrop: time => `var(--synthwave-art-sun-${time}) center 8% / 24% auto no-repeat, var(--synthwave-art-stars-near)`,
  verge(kit) {
    kit.group({ at: [-3.95, 0, .75] }, () => palm(kit, 2.8));
    kit.group({ at: [3.77, 0, -.6], turn: Math.PI }, () => palm(kit, 2.1));
  },
};

export default {
  shape: 'square',
  around: 'land',
  air: { day: 'none', night: 'none' },
  travel: 'road',
  light: { from: [-0.5, 0.7, 0.56] },
  look: { clouds: 0, haze: 0.9 },
  day: {
    ground: '#ffe2ee', seam: '#e6c7ed', floor: '#e3e0ff', hill: ['#eabbee', '#b4cafa'], side: '#834abe', off: '#b77fd0',
    water: '#f6dff2', shallow: '#f6dff2', deep: '#dabdf6', foam: '#ffffff', haze: '#ffdcbd',
    road: '#382368', lane: '#ffbb68', kerb: '#d63fae',
    across: ['#d08edf', '#e9a9d8', '#edc4e6'], back: ['#72ccdc', '#a9d6e2', '#cbdcee'],
    // The same lines at night, which only shine a little.
    pinkish: ['#742677', '#58216e', '#381757'], bluish: ['#245783', '#194367', '#182f58'],
    leaf: ['#5a2c90', '#6c3aa4', '#4e2482'], trunk: '#6a3a92', rib: ['#d0489f', '#8f5cf0', '#d0489f', '#2fa9b8'], marble: '#fff6fd', pool: '#4fd0de', deepend: '#1b5a8c',
    wall: ['#f6e6fb', '#ffd9ea', '#dccbff', '#ffe5d2'], roof: ['#ff5fa8', '#8f5cf0', '#ff9a5c', '#d44bd0'], accent: '#e0218a',
    case: ['#8f6fdc', '#b06be0', '#6f7be8', '#c86cc6'], dark: '#2a1452', jet: '#1a0b3d', glass: '#8e7bd0', metal: '#b9add6', chrome: '#e2dcf6',
    tape: '#4b2a94', ribbon: '#6a2f3c', ivory: '#fff6fd', groove: '#4a2c86', truck: '#fff6fd', tail: '#ff3b5c', screen: ['#7df3ff', '#ff9be2', '#b9a2ff'],
    orc: '#ec1f97', blush: '#ff6fbf', brow: '#4a22a0', tusk: '#fff3df', mouth: '#8f0f62', hair: '#5a1f9c', gold: '#f2b134', denim: '#3f4fb0',
    pink: '#e0218a', cyan: '#12a3ae', violet: '#8a3ffc', yellow: '#ffc93d', orange: '#ff9a4d', warm: '#ff9f6b', white: '#fff6fd',
    sun: '#ffe9d2', sky: '#e2d2ff', smoke: '#fff2fb', light: '#ffd27a',
    disc: ['#ffeb81', '#ffc650', '#ff9a48', '#ff7457', '#ff426d', '#ff2996', '#e62ccb', '#b842ff'],
    // Work is electric blue, because the theme paints it almost like a review.
    working: '#3d7dff', reviewing: '#22dbf0', ready: '#58f08c', planning: '#ffe14d',
    crew: ['#ff4f9a', '#22b8c6', '#ffb52e', '#8a5cff', '#ff7a4d', '#39b98a'],
  },
  night: {
    ground: '#291b60', seam: '#42287c', floor: '#171043', hill: ['#612783', '#263e88'], side: '#211157', off: '#4a2c8a',
    water: '#110c33', shallow: '#110c33', deep: '#090824', foam: '#5fb4d6', haze: '#30104d',
    road: '#090621', lane: '#e59368', kerb: '#4a2270',
    leaf: ['#4a2488', '#552a94', '#40207c'], trunk: '#4a2a80', rib: ['#d83f9e', '#7c4fe0', '#b8388e', '#2a94b4'], marble: '#7c68b8', pool: '#1c5a94',
    wall: ['#4a2f8f', '#5a2a86', '#3d3496', '#55306f'], roof: ['#a8327a', '#5a35b0', '#a8543f', '#86308c'], accent: '#ff4fb8',
    case: ['#33248a', '#4a2390', '#2a2f8c', '#55257e'], dark: '#160a35', jet: '#120630', glass: '#1a1046', metal: '#6d62a0', chrome: '#a79ddc',
    tape: '#2a1766', ribbon: '#a85a62', ivory: '#a99ad8', groove: '#33186a', truck: '#b9acdc', tail: '#ff4a68', screen: ['#7df3ff', '#ff9be2', '#b9a2ff'],
    orc: '#d01f8c', blush: '#f0559f', brow: '#3a1a86', tusk: '#e6d6e6', mouth: '#6d0d52', hair: '#4a1a8a', gold: '#d49a3a', denim: '#2f3a94',
    pink: '#ff4fb8', cyan: '#2de2e6', violet: '#b45cff', yellow: '#ffe66d', orange: '#ffa25c', warm: '#ff9f6b', white: '#c9b8f0',
    sun: '#b7a2ff', sky: '#8f72e0', smoke: '#6b4fa0', light: '#ffc66b',
    working: '#3d7dff', reviewing: '#22dbf0', ready: '#58f08c', planning: '#ffe14d',
  },
  parts: {
    ground(kit, plot) {
      streets(kit);
      cityBlock(kit, plot);
    },

    // The keys of a piano as large as a street. Whoever crosses it plays it.
    bridge(kit, { length }) {
      const [from, to] = [-0.62, length + 0.62];
      const count = Math.round((to - from) / 0.36);
      const deep = (to - from) / count;
      kit.box('jet', [1.24, 0.12, to - from], [0, -0.12, (from + to) / 2]);
      for (let i = 0; i < count; i++) {
        const z = from + (i + 0.5) * deep;
        kit.box('ivory', [1.16, 0.07, deep * 0.88], [0, 0, z]);
        if (i < count - 1 && [1, 1, 0, 1, 1, 1, 0][i % 7]) kit.box('jet', [0.68, 0.08, deep * 0.5], [0.24, 0.06, z + deep / 2]);
      }
      both(side => {
        const color = side < 0 ? 'pink' : 'cyan';
        for (const z of [from + 0.08, (from + to) / 2, to - 0.08]) kit.bar('jet', [side * 0.62, -0.1, z], [side * 0.62, 0.5, z], 0.08);
        tube(kit, color, [[side * 0.62, 0.52, from], [side * 0.62, 0.52, to]], 0.08, { lit: color });
      });
    },

    hall,
    wild: (kit, { room }) => wild(kit, room),

    // The band plays all night on a record as large as the square.
    landmark(kit, { done }) {
      kit.group({ turn: FRONT }, () => {
        record(kit);
        kit.post('side', [2.62, 0.22], [0, 0.04, 0], { sides: 28 });
        kit.post('dark', [2.56, 0.05], [0, 0.26, 0], { sides: 28 });
        kit.ring('pink', [2.6, 0.12], [0, 0.27, 0], { sides: 28, glow: 1.1 });
        // One lamp comes on at the edge of the stage for every run that merged.
        for (let i = 0; i < 25; i++) kit.dome(i < done ? 'yellow' : 'groove', [0.1, 0.12], spot(TURN + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.115, 2.36, 0.3), { sides: 6, detail: 2, glow: i < done ? 1.2 : 0 });
        kit.group({ at: [0, 2.34, -1.68], tilt: -0.51 }, () => sun(kit, 2.64));
        kit.light('pink', 9, [0, 1, 1.2], { strength: 0.48, day: 0 });
        kit.light('orange', 6, [0, 1.5, -3.65], { strength: 0.36, halo: 4.9, day: 0.12 });
        // A palm and a stack of speakers on either side of the sunset.
        both(side => {
          const tint = side < 0 ? 'cyan' : 'pink';
          kit.group({ at: [side * 4.06, 0.06, -1.94], turn: -TURN - side * 0.62 }, () => palm(kit, side < 0 ? 4.82 : 4.48, 0.28));
          kit.group({ at: [side * 3.16, 0.06, -2.45], turn: -side * 0.28 }, () => {
            kit.box('groove', [1.1, 1.86, 0.85], [0, 0, 0], { round: 0.06 });
            kit.box('jet', [1, 1.74, 0.06], [0, 0.06, 0.42]);
            speaker(kit, 0.36, [0, 0.59, 0.46], true, tint);
            speaker(kit, 0.22, [0, 1.35, 0.46], true, tint);
            kit.box(tint, [0.84, 0.06, 0.06], [0, 1.73, 0.46], { glow: 1 });
          });
        });
        // The orc has the keys.
        kit.group({ at: [0, 0.3, 0.42] }, () => {
          kit.box('dark', [2.3, 0.9, 0.56], [0, 0, 0], { round: 0.05 });
          tube(kit, 'pink', [[-1.12, 0.04, 0.3], [1.12, 0.04, 0.3], [1.12, 0.88, 0.3], [-1.12, 0.88, 0.3], [-1.12, 0.04, 0.3]], 0.06);
          meter(kit, [1.9, 0.6], [0, 0.46, 0.29], true, 9);
          kit.box('white', [2.1, 0.12, 0.6], [0, 0.9, 0]);
          kit.group({ at: [0, 1.02, -0.26], turn: Math.PI }, () => keys(kit, 1.9, [0, 0, 0], true, { deep: 0.34, count: 14 }));
        });
        // They all sway to it, each in their own way.
        kit.moving({ at: [0, 0.3, -0.32], scale: 2.7 }, one => {
          orc(one, { jacket: 'white', shirt: 'cyan', legs: 'dark', hands: [[-0.2, 0.44, 0.2], [0.2, 0.44, 0.2]], fine: true });
          // Headphones, just in front of those pointed ears.
          tube(one, 'jet', Array.from({ length: 11 }, (_, i) => {
            const angle = i * Math.PI / 10;
            return [Math.cos(angle) * 0.23, 0.82 + Math.sin(angle) * 0.25, 0.035];
          }), 0.05, {});
          both(side => {
            one.post('jet', [0.096, 0.09], [side * 0.18, 0.81, 0.07], { lean: -side * TURN, sides: 10 });
            one.post('cyan', [0.078, 0.035], [side * 0.27, 0.81, 0.07], { lean: -side * TURN, sides: 10, glow: 0.9 });
          });
        }, (one, t) => {
          one.rotation.z = Math.sin(t * 1.4) * 0.05;
          one.position.y = Math.abs(Math.sin(t * 1.4)) * 0.018;
        });
        kit.moving({ at: [1.62, 0.3, 0.72], turn: -0.25, scale: 1.95 }, one => {
          orc(one, { jacket: 'cyan', shirt: 'yellow', legs: 'violet', hands: [[-0.17, 0.32, 0.29], [0.33, 0.48, 0.25]], braids: true, fine: true });
          keytar(one);
        }, (one, t) => {
          one.rotation.z = Math.sin(t * 1.4 + 0.5) * 0.07;
          one.rotation.y = Math.sin(t * 0.7) * 0.22;
        });
        kit.moving({ at: [-1.62, 0.3, 0.72], turn: 0.3, scale: 1.8 }, one => bot(one, 'violet'), (one, t) => {
          one.rotation.y = Math.sin(t * 0.7 + 1) * 0.4;
          one.position.y = Math.abs(Math.sin(t * 1.4 + 0.8)) * 0.05;
        });
      });
    },
    keepsake(kit, { index }) {
      cassette(kit, ['cyan', 'pink', 'yellow'][index % 3]);
    },

    site, works, tower, signal, bunting, flag, ruin,

    home(kit, { awake }) {
      kit.shade([1.7, 1.7], [0, 0.03, 0], 0.32);
      arcade(kit, awake);
    },
    worker(kit, { role, index }) {
      if (role === 'clearer') return cleaner(kit);
      if (role === 'crew' && index !== 1) return bot(kit);
      orc(kit, { braids: index === 1, shades: role === 'reviewer', jacket: role === 'crew' ? 'crew' : 'white' });
    },

    // The road crew, with room for everything that is left of a run.
    wagon(kit, { cargo }) {
      kit.group({ at: [0, STREET + 0.04, 0], scale: 0.92 }, () => {
        pickup(kit);
        if (cargo === 'rubble') {
          for (let i = 0; i < 9; i++) {
            const [x, , z] = spot(i * 2.4, 0.1 + (i % 3) * 0.16);
            kit.box(['case', 'dark', 'metal', 'wall'][i % 4], [0.36, 0.26, 0.3], [x, 0.66 + (i > 4 ? 0.22 : 0), z * 1.4 - 0.86], { turn: i, tilt: (i % 3) * 0.3 });
          }
          kit.bar('pink', [-0.3, 0.8, -1.5], [0.34, 1.3, -0.5], 0.08);
        } else if (cargo === 'keepsake') kit.group({ at: [0, 0.68, -0.86], turn: 0.3, scale: 0.86 }, () => kit.part('keepsake', { index: 0 }));
        else {
          kit.box('jet', [0.7, 0.4, 0.5], [0, 0.66, -1.1]);
          kit.bar('metal', [0.36, 0.7, -1.4], [0.36, 0.86, -0.3], 0.08);
        }
        kit.ray('light', [4, 1.7], [0, 0.5, 1.5], { tilt: 0.12, strength: 1, day: 0.15 });
      });
    },
    // Everybody keeps to the right.
    roamer(kit, { index }) {
      kit.group({ at: [-0.47, STREET + 0.04, 0], scale: 0.74 }, () => {
        TRAFFIC[index % TRAFFIC.length](kit);
        kit.ray('light', [3.8, 1.5], [0, 0.36, 1.1], { tilt: 0.09, strength: 0.9, day: 0.1 });
      });
    },
  },
};
