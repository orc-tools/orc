// Jellyfish: a town at the bottom of the sea. By day the sun comes down through
// the waves, by night only what glows can be seen. In the middle of town the
// octopus keeps its treasure, and a bar of gold is added for every merge.
import { dapple } from '/js/townlet-ground.js';
import {
  anglerfish, arm, between, butterflyfish, chain, crab, FRONT, humpback, jelly, limb, manta, octopusHead, orc, scallop, spot, starfish, TAU, TURN, turtle,
} from './cast.js';
import { halls, plans } from './halls.js';
import { anemone, bay, brain, coast, crust, grass, grow, net, redCoral, seaFan, seaGlass, staghorn } from './reef.js';

/** How high the scaffolding has to reach at each level. */
const builtTo = [1.7, 2.5, 3.2, 3.8, 4.2];

/** A chest with its lid open, 1.5 wide. `gold` is how high it is piled. */
function chest(kit, gold) {
  kit.box('wood', [1.5, 0.66, 0.95], [0, 0, 0], { round: 0.05 });
  kit.box('dark', [1.36, 0.045, 0.8], [0, 0.65, 0]);
  for (const x of [-0.5, 0.5]) kit.box('brass', [0.14, 0.69, 1.01], [x, 0, 0]);
  kit.box('brass', [1.56, 0.1, 1.01], [0, 0.58, 0]);
  kit.box('brass', [0.26, 0.3, 0.06], [0, 0.4, 0.49], { round: 0.03, shade: 1.12 });
  kit.group({ at: [0, 0.68, -0.46], tilt: -0.42 }, () => {
    kit.box('wood', [1.5, 0.9, 0.2], [0, 0, 0], { round: 0.09 });
    for (const x of [-0.5, 0.5]) kit.box('brass', [0.14, 0.93, 0.25], [x, 0, 0]);
  });
  kit.group({ at: [0, 0.6, 0], scale: [1, gold, 0.62] }, () => kit.dome('gold', [0.66, 0.5], [0, 0, 0], { sides: 9, glow: 0.45 }));
  for (let i = 0; i < 9; i++) {
    const [x, , z] = spot(i * 2.4, 0.14 + i * 0.05);
    kit.post('gold', [0.1, 0.035], [x * 1.1, 0.64 + gold * (0.46 - i * 0.036), z * 0.66], { sides: 8, tilt: kit.random(-0.8, 0.8), lean: kit.random(-0.8, 0.8), glow: 0.6 });
  }
  for (const [x, y, z, color, size] of [[-0.36, 0.86, 0.26, 'pearl', 0.11], [0.3, 0.9, 0.24, 'pearl', 0.09], [0.06, 1.02, 0.12, 'red', 0.1], [-0.12, 0.84, 0.34, 'teal', 0.09]]) {
    kit.ball(color, size, [x, y * (0.72 + gold * 0.28), z], { detail: 0, glow: 0.55 });
  }
}

/** The wheel of a ship, around its hub. It faces +z. */
function helm(kit, size) {
  kit.ring('wood', [size * 0.72, size * 0.17], [0, 0, 0], { tilt: TURN, sides: 14 });
  kit.ring('brass', [size * 0.72, size * 0.07], [0, 0, size * 0.09], { tilt: TURN, sides: 14 });
  for (let i = 0; i < 8; i++) {
    const [x, y] = [Math.cos((i / 8) * TAU), Math.sin((i / 8) * TAU)];
    kit.bar('wood', [0, 0, 0], [x * size, y * size, 0], size * 0.09);
    kit.ball('wood', size * 0.085, [x * size, y * size, 0], { detail: 0, shade: 1.14 });
  }
  kit.post('brass', [size * 0.19, size * 0.2], [0, 0, -size * 0.1], { tilt: TURN, sides: 9 });
}

/** A lamp in a net, the way fishers hang them out. */
function lamp(kit, at, size = 1, on = true) {
  kit.group({ at, scale: size }, () => {
    kit.post('brass', [0.15, 0.06], [0, 0, 0], { sides: 7 });
    kit.ball(on ? 'light' : 'glass', [0.14, 0.17, 0.14], [0, 0.2, 0], { detail: 1, glow: on ? 1 : 0 });
    for (let i = 0; i < 4; i++) kit.bar('brass', spot(i * TURN + 0.3, 0.15, 0.04), spot(i * TURN + 0.3, 0.15, 0.36), 0.035);
    kit.cone('brass', [0.19, 0.14], [0, 0.34, 0], { sides: 7 });
  });
}

/** Rope that sags between two points. */
function rope(kit, from, to, sag, steps = 5) {
  let last = from;
  for (let i = 1; i <= steps; i++) {
    const share = i / steps;
    const [x, y, z] = between(from, to, share);
    const next = [x, y - Math.sin(share * Math.PI) * sag, z];
    kit.bar('rope', last, next, 0.06, { sides: 3 });
    last = next;
  }
}

export const agents = {
  backdrop: time => `url("${new URL(`../sea-${time}.webp`, import.meta.url)}") 34% top / 136% auto no-repeat`,
  night: { water: '#051729', octopus: ['#9571ee', '#a774ec', '#6284da', '#4dabd0', '#41d2c4'] },
  hall(kit, place) {
    // The smaller Agents islets already have their own gardens.
    hall(kit, place, kit.pick([0, 1, 2]));
  },
  edge(kit) {
    jelly(kit, kit.pick(['pink', 'lilac', 'teal']), kit.random(.5, .95), { glow: .55 });
  },
  ground(kit, { centre }) {
    kit.spun('slate', [[0, -1.2], [3.6, -1.2], [4.35, -.35], [4.1, -.06], [0, 0]], [0, 0, 0], { sides: 16 });
    kit.post('ground', [3.9, .13], [0, -.12, 0], { sides: 16 });
    for (let i = 0; i < 24; i++) {
      const a = TAU * i / 24;
      const size = kit.random(.38, .78);
      kit.ball(kit.pick(['stone', 'rock', 'teal', 'violet']), [size, .65 * size, size], spot(a, 4, -.14), { detail: 0 });
      if (i % 3 === 0) kit.ball('gleam', .095, spot(a, 4, .28), { glow: .95 });
    }
    if (centre) return;
    for (const [i, coral] of [() => brain(kit, 'lilac', .88), () => staghorn(kit, 'teal', 1.6),
      () => redCoral(kit, 1.35, 'pink'), () => anemone(kit, 'amber', .9)].entries()) {
      kit.group({ at: spot(2.42 + i * .98, 3.78), turn: i }, coral);
    }
    seaGlass(kit, [.6, 0, 3.6], [3.6, 0, .6], 10);
    starfish(kit, 'amber', .62, [2.5, .04, 2.75], { glow: .45 });
  },
};

function hall(kit, { level, busy, state }, kind) {
  kit.shade([5.2, 5.2], [0.2, 0.05, 0.2], 0.4);
  (state === 'planning' ? plans : halls)[kind](kit, level, busy);
  if (!busy) return;
  kit.light('light', 4.6, [0.6, 1, 2.6], { strength: 0.85, day: 0 });
  kit.light('light', 4.2, [2.7, 1, 0], { strength: 0.75, day: 0 });
}

export default {
  shape: 'round',
  around: 'land',
  air: { day: 'bubbles', night: 'sparks' },
  travel: 'air',
  light: { from: [-0.32, 0.86, 0.62], sun: 1.18, sky: 1.08 },
  look: { clouds: 1.35, haze: 0.92 },
  day: {
    ground: '#f1d8ac', sand: '#fff1d2', path: '#e6c596', turf: '#469e9e', moss: '#67b7a4', shoal: '#9bd5bb', caustic: '#fffef4', glimmer: '#81cabe', slate: '#2f5876', rock: '#486e89', stone: '#a9b3bf',
    water: '#087fab', shallow: '#45c5c7', deep: '#0b417a', foam: '#f2ffff', haze: '#46afcc', sky: '#c3f0ff', sun: '#fff1d4', smoke: '#e6f7f5',
    // Corals and plants
    lilac: '#b78fd2', pink: '#f58aa6', red: '#e2503d', lime: '#c2cf55', teal: '#37b09f', violet: '#8762c4', magenta: '#d4559b', amber: '#ffa03c', cream: '#fff1d6',
    kelp: ['#7d9a35', '#96a83f', '#63873a'], grass: ['#5fb06c', '#86bf5c', '#3f9c78'], seaglass: ['#6fd3c6', '#b5ecd8', '#f7cf5a', '#8fb7ee'],
    // What people make
    wall: '#fbead2', roof: ['#c08bd6', '#f58a7e', '#4db6b0', '#ec7aa6'], wood: '#9b6a42', beam: '#5f3f2c', driftwood: '#b99a78', door: '#7a4a33', rope: '#e8d3a0',
    brass: '#efb557', copper: '#d47955', iron: '#5b6674', rubber: '#3b4a5c', gold: '#ffca47', pearl: '#fff4ee', clay: '#d08256', canvas: '#fbf3df',
    glass: '#2f6277', bubble: '#ffffff', float: ['#ff7a4d', '#ffd24d', '#4fc3b6', '#f5f0e0'],
    // Who lives here
    skin: ['#3ec6be', '#31b2ae', '#58d2c6', '#2ba3a6'], hair: '#6d3d28', brow: '#164259', dark: '#10293c', ivory: '#fff6e4', fin: '#24506b',
    octopus: ['#a167ed', '#886cec', '#628fee', '#4cbdda', '#4ce5c8'], sucker: '#ffabc9', crab: '#ee6a4c', shellfish: '#fbb795',
    moon: '#75e9ff', bloom: '#ff889f',
    whale: '#3d6f9e', belly: '#e6eef0', manta: '#2d558c', turtle: '#6ba368', carapace: '#8d6a3c', angler: '#5b4168', maw: '#a03a55', nettle: '#ffd3dc',
    fish: ['#ffcf2e', '#ffab2b', '#ff7c3a'], clam: '#cbb6dd', lip: '#3f7fd8', vest: '#ff8a2a', helmet: '#ffd23c',
    light: '#ffd98c', flame: '#ff9a3a', gleam: '#bff6ea', lure: '#ffcf70', accent: '#1f8fb0',
    // The theme paints these almost like the sea, a review and a run that needs you.
    ready: '#86e05a', working: '#5fa8ff', failed: '#f2617a',
  },
  night: {
    ground: '#305778', sand: '#477694', path: '#28496c', turf: '#15435e', moss: '#185b71', shoal: '#28758a', caustic: '#62a6b7', glimmer: '#257793', slate: '#0d2542', rock: '#1b365e', stone: '#45628a',
    water: '#061e47', shallow: '#0d4968', deep: '#030e2a', foam: '#6fd6e0', haze: '#071a40', sky: '#5995d6', sun: '#98d6ff', smoke: '#5a7fae',
    lilac: '#8864cd', pink: '#c35793', red: '#c34963', lime: '#5f9b80', teal: '#269e9f', violet: '#714fc8', magenta: '#ac408f', amber: '#c97a44', cream: '#93a9c4',
    kelp: ['#2f5b4c', '#3c6650', '#275047'], grass: ['#22695f', '#2e7464', '#1a5a5e'], seaglass: ['#3f9fa6', '#6fb7b8', '#a08c52', '#5676b4'],
    wall: '#7f8fb0', roof: ['#6450a4', '#95506e', '#276f84', '#8d4680'], wood: '#4e3f4c', beam: '#2d2839', driftwood: '#5c5f73', door: '#3d2d3c', rope: '#8b8a8a',
    brass: '#b48a53', copper: '#904d55', iron: '#2c3a54', rubber: '#1c2a42', gold: '#ffc456', pearl: '#b9c6e2', clay: '#6d4a58', canvas: '#8796b2',
    glass: '#0f2038', bubble: '#9fe6ee', float: ['#b2543f', '#a98a42', '#2b7f86', '#8a93a6'],
    skin: ['#2a8d96', '#227f8a', '#3a9c9f', '#1f7583'], hair: '#3c2835', brow: '#0a2338', dark: '#071626', ivory: '#c3d0e0', fin: '#153452',
    octopus: ['#935bea', '#7862e2', '#5081e6', '#34b3d1', '#4fe4cd'], sucker: '#f799c9', crab: '#b2503f', shellfish: '#b07f78',
    moon: '#4edcfd', bloom: '#ff72be',
    whale: '#23467a', belly: '#8aa2c2', manta: '#1b3668', turtle: '#376a62', carapace: '#4b4448', angler: '#352a4e', maw: '#5e2344', nettle: '#c9a2e6',
    fish: ['#c79a34', '#b97e34', '#b95a3c'], clam: '#7466a8', lip: '#3560b8',
    light: '#ffcf70', gleam: '#5ff2e0', lure: '#ffcf70', accent: '#5fe6d6', ready: '#8ff066', failed: '#ff6f86',
    // As by day. The theme would paint work in the colour that a review has by day, and a plan almost like a run that needs you.
    working: '#5fa8ff', reviewing: '#3fe6ea', planning: '#ffc93d',
  },
  parts: {
    ground(kit, { wild }) {
      // The low shelves leave space for the bridges. Only the unoccupied reefs
      // have deep pools: the sandy ones get a shore to match their settlement.
      const radius = wild ? kit.random(4.54, 5.06) : 4.82;
      const { heads, reach } = coast(kit, radius);
      const top = wild ? kit.pick(['turf', 'moss', 'turf', 'rock']) : 'ground';
      kit.post('rock', [radius, 0.7], [0, -0.8, 0], { sides: 12 });
      kit.post(top, [radius, 0.32, radius - 0.08], [0, -0.32, 0], { sides: 16 });
      heads.forEach(({ angle, far, wide }, i) => kit.post(top, [wide, 0.46, wide * 0.95], spot(angle, far, -0.5 - i * 0.02), { sides: 10, turn: i, shade: 0.94 }));
      crust(kit, reach);
      if (wild) {
        const colors = kit.pick([['moss', 'shoal'], ['shallow', 'water'], ['turf', 'glimmer'], ['moss', 'turf']]);
        const angle = kit.random(0, TAU);
        const count = kit.pick([1, 2, 3]);
        for (let i = 0; i < count; i++) {
          const wide = kit.random(3.1, 3.7) / Math.sqrt(count);
          const at = spot(angle + i * TAU / count, radius - wide - 0.45);
          dapple(kit, colors[0], i * 2, wide, at, { sides: 10 });
          dapple(kit, colors[1], i * 2 + 1, wide * 0.76, at, { sides: 9 });
        }
        net(kit, 'glimmer', ([x, , z]) => Math.hypot(x, z) < radius - 0.56);
        return;
      }
      // Sand still shows through when only a chart or a wreck is left.
      dapple(kit, 'sand', 0, 3.12, [-0.75, 0, -0.75], { from: 0.009, sides: 13 });
      dapple(kit, 'shoal', 1, kit.random(1.2, 1.85), spot(kit.random(0, TURN), 2.68), { from: 0.009, sides: 9 });
      net(kit, 'caustic', ([x, , z]) => Math.hypot(x, z) < 4.26 && Math.hypot(x + 0.75, z + 0.75) > 2.7);
    },

    // Planks from a wreck, on ropes that a few floats hold up.
    bridge(kit, { length }) {
      const [from, to] = [-0.75, length + 0.75];
      const at = share => from + share * (to - from);
      for (const side of [-0.4, 0.4]) kit.bar('beam', [side, -0.06, from], [side, -0.06, to], 0.12);
      for (let i = 0; i < 11; i++) kit.box('driftwood', [1.04 + (i % 3) * 0.1, 0.08, 0.23], [(i % 2) * 0.06 - 0.03, 0.02, at((i + 0.5) / 11)], { turn: ((i % 3) - 1) * 0.06, shade: 0.88 + (i % 4) * 0.07 });
      for (const side of [-0.62, 0.62]) {
        for (const share of [0.04, 0.5, 0.96]) limb(kit, 'driftwood', [side, -0.2, at(share)], [side * 1.04, 0.72, at(share)], [0.07, 0.055], { sides: 5, shade: 0.86 });
        rope(kit, [side * 1.03, 0.66, at(0.04)], [side * 1.03, 0.66, at(0.5)], 0.14, 3);
        rope(kit, [side * 1.03, 0.66, at(0.5)], [side * 1.03, 0.66, at(0.96)], 0.14, 3);
        for (const [i, share] of [0.27, 0.73].entries()) kit.ball(`float.${side < 0 ? i : i + 2}`, 0.17, [side * 1.03, 0.5, at(share)], { detail: 0, lit: i ? 'lure' : 'gleam' });
      }
    },

    wild: (kit, { room }) => grow(kit, room),

    landmark(kit, { done }) {
      kit.group({ turn: FRONT }, () => {
        kit.spun('rock', [[2.55, 0], [2.5, 0.24], [2.1, 0.52], [1.2, 0.74], [0, 0.8]], [0, 0, 0], { sides: 12 });
        for (const [x, z, size, tall] of [[-1.5, -1.5, 0.8, 0.9], [1.35, -1.6, 0.9, 1.1], [0, -1.9, 0.9, 1.4], [-2.1, -0.4, 0.5, 0.5]]) kit.ball('rock', [size, tall, size], [x, 0.1, z], { shade: 1.04, detail: 1 });
        for (const [x, y, z, color, size] of [[-1.6, 0.86, -1.3, 'teal', 0.4], [1.5, 1, -1.4, 'magenta', 0.42], [2.1, 0.2, -0.5, 'lilac', 0.34]]) kit.group({ at: [x, y, z] }, () => brain(kit, color, size));
        kit.group({ at: [0.5, 1.3, -2] }, () => staghorn(kit, 'lime', 1.1));
        kit.group({ at: [-2.2, 0.1, 0.55] }, () => anemone(kit, 'amber', 0.8));
        kit.group({ at: [0.1, 0.44, 1.6], turn: -0.12, scale: 0.94 }, () => chest(kit, 1));
        // One bar for every place that has finished.
        for (let i = 0; i < Math.min(done, 20); i++) {
          const [row, side] = [[0, 0, 0, 0, 1, 1, 1, 2, 2, 3][i % 10], i < 10 ? 1 : -1];
          const across = [0, 1, 2, 3, 0, 1, 2, 0, 1, 0][i % 10] - (3 - row) / 2;
          kit.box('gold', [0.2, 0.15, 0.42], [side * 1.38 + across * 0.235, 0.44 + row * 0.16, 1.78 - Math.abs(across) * 0.05], { round: 0.035, glow: 0.42, tilt: 0.12 });
        }
        kit.group({ at: [0, 0.86, -0.55], scale: 1.06 }, () => {
          kit.spun('octopus.0', [[1.15, 0], [0.86, 0.2], [0.66, 0.6]], [0, -0.1, 0.05], { sides: 12 });
          kit.moving({ at: [0, 0.32, -0.05] }, octopusHead, (head, t) => {
            head.rotation.set(Math.sin(t * 0.31) * 0.05 - 0.27, Math.sin(t * 0.19) * 0.32, Math.sin(t * 0.23) * 0.05);
            head.scale.setScalar(1 + Math.sin(t * 0.7) * 0.018);
          });
          const low = [0, -0.35, 0.94];
          arm(kit, [[-0.6, 0.1, 0.4], [-1.25, 0.2, 0.95], [-1.5, -0.1, 1.8], [-1, -0.1, 2.35], [-0.6, 0.16, 2.3]], [0.33, 0.07], { under: low });
          arm(kit, [[0.6, 0.1, 0.4], [1.3, 0.3, 0.8], [1.18, 0.48, 1.6], [0.74, 0.44, 1.85]], [0.33, 0.09], { under: low, steps: 9 });
          arm(kit, [[-0.75, 0, 0], [-1.6, 0.1, 0.2], [-2.1, -0.5, 0.8], [-2.05, -0.72, 1.5], [-1.6, -0.62, 1.7], [-1.55, -0.35, 1.45]], [0.34, 0.06], { under: low, steps: 13 });
          arm(kit, [[0.75, 0, 0], [1.6, 0.2, 0.1], [2.15, -0.4, 0.5], [2.2, -0.74, 1.2], [1.8, -0.7, 1.6]], [0.34, 0.07], { under: low });
          arm(kit, [[-0.5, 0, -0.5], [-1.3, 0.2, -0.9], [-1.95, -0.3, -0.7], [-2.2, -0.6, -0.2]], [0.32, 0.08], { steps: 7 });
          arm(kit, [[0.5, 0, -0.5], [1.4, 0.2, -0.9], [2, -0.3, -0.7], [2.1, -0.6, -0.4]], [0.32, 0.08], { steps: 7 });
          // Two are free: one for a lamp, one for the wheel that steers the town.
          kit.moving({ at: [-0.7, 0.3, -0.2] }, left => {
            arm(left, [[0, 0, 0], [-0.8, 0.45, 0], [-1.25, 1.4, 0.15], [-0.95, 2.35, 0.3], [-0.45, 2.5, 0.42]], [0.32, 0.07], { under: [0, -0.2, 0.97] });
            left.bar('rope', [-0.45, 2.5, 0.42], [-0.45, 2.24, 0.44], 0.045);
            lamp(left, [-0.45, 1.74, 0.44], 1.35);
            left.light('light', 4.8, [-0.45, 2, 0.6], { strength: 0.68, halo: 1.55, day: 0.15 });
          }, (left, t) => {
            left.rotation.set(Math.sin(t * 0.37) * 0.05, 0, Math.sin(t * 0.43) * 0.07);
          });
          kit.moving({ at: [0.7, 0.3, -0.2] }, right => {
            arm(right, [[0, 0, 0], [0.85, 0.35, 0], [1.4, 1.05, 0.15], [1.35, 1.75, 0.3]], [0.32, 0.12], { under: [0, -0.2, 0.97], steps: 9 });
            right.moving({ at: [1.34, 1.86, 0.58], tilt: -0.38 }, wheel => helm(wheel, 0.72), (wheel, t) => {
              wheel.rotation.z = Math.sin(t * 0.21) * 1.7;
            });
          }, (right, t) => {
            right.rotation.set(0, Math.sin(t * 0.29) * 0.06, Math.sin(t * 0.33 + 2) * 0.05);
          });
        });
        kit.light('gold', 4, [0, 1.1, 2.4], { strength: 0.62, halo: 1.25, day: 0.1 });
        // Two living lanterns float just outside the reach of the arms.
        for (const [x, y, z, size, color] of [[-3.56, 3.62, -0.5, 0.92, 'bloom'], [3.65, 4, -0.45, 0.74, 'moon']]) {
          kit.group({ at: [x, 0, z], sway: 0.06 }, () => {
            kit.group({ at: [0, y, 0], lean: x * 0.05, tilt: -0.18 }, () => jelly(kit, color, size, { glow: 0.7, heart: 'pearl' }));
          });
          kit.light(color, 4.5, [x, y, z], { strength: 0.42, halo: size * 2.3, day: 0.08 });
        }
        // The near side of the shoal rises, so it never passes over the face.
        kit.moving({ at: [0, 7.1, -0.55], tilt: -0.44 }, round => {
          for (let i = 0; i < 9; i++) {
            const angle = i * 0.36;
            const at = spot(angle, round.random(2.75, 3.65), (i % 3 - 1) * 0.42);
            round.group({ at, turn: -angle, scale: round.random(0.6, 0.85) }, () => butterflyfish(round));
          }
        }, (round, t) => {
          round.rotation.y = -t * 0.14;
          round.position.y = Math.sin(t * 0.4) * 0.25;
        });
      });
    },

    // One of the six finds of the theme, on a coral of its own.
    keepsake(kit, { index }) {
      kit.post('rock', [0.32, 0.26, 0.24], [0, 0, 0], { sides: 8 });
      kit.post('roof', [0.22, 0.2, 0.5], [0, 0.22, 0], { sides: 10, shade: 0.8 });
      kit.post('gold', [0.52, 0.06, 0.54], [0, 0.4, 0], { sides: 12, glow: 0.38 });
      kit.post('roof', [0.52, 0.04, 0.47], [0, 0.45, 0], { sides: 12 });
      kit.group({ at: [0, 0.49, 0] }, () => {
        const find = index % 6;
        if (find === 0) {
          // A pearl in its shell.
          kit.group({ at: [0, 0.07, -0.3], tilt: 0.06 }, () => scallop(kit, 'lilac', 0.74, { ribs: 7, spread: 1.8 }));
          kit.group({ at: [0, 0.12, -0.32], tilt: -1.2 }, () => scallop(kit, 'lilac', 0.78, { ribs: 7, spread: 1.8 }));
          kit.ball('pearl', 0.17, [0, 0.26, 0.06], { glow: 0.85 });
        } else if (find === 1) {
          // A nautilus.
          kit.group({ at: [0, 0.4, 0], scale: [0.74, 1, 1] }, () => {
            for (const [radius, thick, x, y] of [[0.24, 0.3, 0, 0], [0.13, 0.22, -0.03, 0.02], [0.05, 0.13, -0.04, 0.03]]) kit.ring('cream', [radius, thick], [x, y, radius * 0.14], { tilt: TURN, sides: 12 });
            for (let i = 0; i < 6; i++) kit.ball('clay', [0.045, 0.16, 0.17], spot(0.5 + i * 0.62, 0.26, 0).map((v, k) => [v, spot(0.5 + i * 0.62, 0.26)[2], 0][k]), { lean: 0.5 + i * 0.62 - TURN, detail: 0 });
            kit.ball('cream', [0.2, 0.16, 0.18], [0.24, -0.24, 0], { detail: 1, shade: 1.06 });
          });
        } else if (find === 2) {
          kit.group({ at: [0, 0.36, 0], tilt: TURN - 0.3 }, () => starfish(kit, 'amber', 0.62));
        } else if (find === 3) {
          // A sand dollar.
          kit.group({ at: [0, 0.4, 0], tilt: TURN - 0.3 }, () => {
            kit.post('cream', [0.4, 0.1], [0, 0, 0], { sides: 14 });
            for (let i = 0; i < 5; i++) kit.ball('seaglass.3', [0.06, 0.04, 0.13], spot((i / 5) * TAU - TURN, 0.2, 0.1), { turn: TURN - (i / 5) * TAU + TURN, detail: 0 });
          });
        } else if (find === 4) {
          kit.group({ turn: -FRONT, scale: 0.62 }, () => seaFan(kit, 'red', 0.78));
        } else {
          // A message in a bottle. It arrived.
          kit.group({ at: [-0.3, 0.2, 0], lean: -TURN + 0.26 }, () => {
            kit.post('canvas', [0.09, 0.42], [0, 0.08, 0], { sides: 7 });
            kit.post('seaglass.0', [0.17, 0.5], [0, 0, 0], { sides: 9, clear: 0.5 });
            kit.post('seaglass.0', [0.17, 0.14, 0.07], [0, 0.5, 0], { sides: 9, clear: 0.5 });
            kit.post('clay', [0.075, 0.13], [0, 0.63, 0], { sides: 7 });
          });
        }
      });
      kit.light(index % 2 ? 'gleam' : 'lure', 1.4, [0, 0.5, 0.4], { strength: 0.6, day: 0 });
    },

    // The map of a treasure that nobody has found yet.
    site(kit) {
      const corners = [[-1.9, 1.9], [1.9, 1.9], [1.9, -1.9], [-1.9, -1.9]];
      // A sheet of slate to draw on, ruled like the chart of a ship.
      kit.box('slate', [4.1, 0.06, 4.1], [0, 0.02, 0]);
      for (const at of [-1.14, -0.38, 0.38, 1.14]) {
        kit.box('stone', [0.05, 0.02, 3.8], [at, 0.075, 0], { shade: 0.62 });
        kit.box('stone', [3.8, 0.02, 0.05], [0, 0.075, at], { shade: 0.62 });
      }
      corners.forEach(([x, z], i) => {
        const [nx, nz] = corners[(i + 1) % 4];
        limb(kit, 'driftwood', [x, 0, z], [x, 0.8, z], [0.08, 0.06], { sides: 5 });
        kit.ball('planning', 0.14, [x, 0.86, z], { detail: 0, glow: 0.8 });
        rope(kit, [x, 0.66, z], [nx, 0.66, nz], 0.12, 4);
        kit.bar('planning', [x, 0.1, z], [nx, 0.1, nz], 0.09, { glow: 0.8 });
      });
      kit.group({ at: [1.95, 0, 1.95], turn: FRONT }, () => {
        kit.ball('rock', [0.7, 0.6, 0.5], [0, 0.1, 0], { detail: 1 });
        kit.group({ at: [0, 0.62, 0.02], tilt: 0.42 }, () => {
          kit.box('canvas', [1.7, 0.05, 1.12], [0, 0, 0]);
          for (const x of [-0.86, 0.86]) kit.bar('canvas', [x, 0.05, -0.56], [x, 0.05, 0.56], 0.13, { sides: 6, shade: 0.94 });
          kit.slab('grass.0', [[-0.6, -0.2], [-0.3, -0.38], [0.05, -0.3], [0.1, 0.05], [-0.3, 0.2]], 0.03, [0, 0.05, 0]);
          for (const [x, z] of [[-0.1, 0.32], [0.12, 0.26], [0.32, 0.12]]) kit.box('planning', [0.12, 0.03, 0.08], [x, 0.05, z], { turn: 0.5, glow: 0.8 });
          for (const turn of [FRONT, -FRONT]) kit.box('planning', [0.42, 0.04, 0.11], [0.52, 0.06, -0.12], { turn, glow: 0.9 });
        });
      });
      kit.light('planning', 3, [2, 0.9, 2], { strength: 0.6, halo: 1, day: 0 });
    },

    hall(kit, place) {
      const kind = kit.pick([0, 1, 2, 3, 4, 5]);
      const side = kit.pick([-1, 1]);
      const shift = side * kit.random(0.1, 0.36);
      kit.group({ at: [-shift, 0, shift], turn: kit.random(-0.24, 0.24), scale: [1, kit.random(0.9, 1.12), 1] }, () => hall(kit, place, kind));
      // A plan starts in ghost mode. Its shoreline must be solid.
      bay(kit, side);
    },

    // The mast of a wreck makes a good derrick, and an octopus has arms enough to run it.
    works(kit, { level }) {
      const top = builtTo[level - 1];
      for (const x of [-1.8, -0.55, 0.7]) {
        for (const z of [2.1, 2.62]) limb(kit, 'driftwood', [x, 0, z], [x + 0.05, top + 0.35, z], [0.06, 0.05], { sides: 5 });
      }
      for (let y = 0.95; y < top; y += 1.1) {
        kit.box('wood', [2.85, 0.08, 0.66], [-0.55, y, 2.36], { shade: 1.1 });
        kit.bar('rope', [-1.8, y + 0.5, 2.64], [0.74, y + 0.5, 2.64], 0.055);
        kit.bar('driftwood', [-0.55, y - 0.9, 2.66], [0.72, y, 2.66], 0.07);
      }
      kit.group({ at: [2.6, 0, -2.05], turn: -FRONT + 0.16 }, () => {
        const mast = top + 1.9;
        for (const [angle, size] of [[0.4, 0.5], [2, 0.44], [3.7, 0.52], [5.2, 0.42]]) kit.ball('rock', [size, size * 0.8, size], spot(angle, 0.42, 0.1), { detail: 0 });
        limb(kit, 'driftwood', [0, 0, 0], [0, mast, 0], [0.17, 0.11], { sides: 7 });
        for (const y of [0.9, mast * 0.5]) kit.post('rope', [0.18, 0.2], [0, y, 0], { sides: 7 });
        kit.moving({ at: [0, mast * 0.42, 0] }, boom => {
          const tip = [0, mast * 0.44, 2.75];
          limb(boom, 'driftwood', [0, 0, 0.1], tip, [0.12, 0.08], { sides: 6 });
          boom.bar('rope', [0, mast * 0.54, 0], tip, 0.05);
          boom.bar('rope', tip, [0, tip[1] - 1.15, tip[2]], 0.05);
          boom.post('brass', [0.13, 0.12], [0, tip[1] - 0.4, tip[2] - 0.06], { tilt: TURN, sides: 8 });
          for (const side of [-0.36, 0.36]) boom.bar('rope', [0, tip[1] - 1.1, tip[2]], [side, tip[1] - 1.5, tip[2]], 0.045);
          boom.box('roof', [0.86, 0.46, 0.56], [0, tip[1] - 1.95, tip[2]], { round: 0.09 });
          boom.box('cream', [0.88, 0.08, 0.58], [0, tip[1] - 1.76, tip[2]]);
        }, (boom, t) => {
          boom.rotation.y = Math.sin(t * 0.17) * 0.42;
          boom.rotation.x = Math.sin(t * 0.26) * 0.05;
        });
        kit.group({ at: [0, mast - 0.2, 0], turn: TURN - 0.16, scale: 0.56 }, () => {
          kit.group({ tilt: -0.14 }, () => octopusHead(kit, true));
          for (let i = 0; i < 6; i++) {
            const angle = (i / 6) * TAU + 0.3;
            arm(kit, [spot(angle, 0.4, 0.4), spot(angle + 0.3, 0.9, 0), spot(angle + 0.9, 0.62, -0.7), spot(angle + 1.7, 0.36, -1.35)], [0.27, 0.09], { steps: 4 });
          }
        });
      });
    },

    // Somebody from the deep takes a good look, with the lamp it was born with.
    tower(kit) {
      // It hangs to the left of the hall, where no name covers it, and its light goes past the front.
      kit.moving({ at: [-2, 3.5, 3] }, round => {
        round.group({ at: [0, 0, 4.3], turn: Math.PI, scale: 1.45 }, () => {
          anglerfish(round, 'reviewing');
          round.ray('reviewing', [5.4, 3.6], [0, 0.76, 1.26], { tilt: 0.72, strength: 0.94, day: 0.9 });
        });
        round.light('reviewing', 4.2, [0, 0.6, 2.4], { strength: 0.68, halo: 2.1, day: 0.35 });
      }, (round, t) => {
        round.rotation.y = -1.7 + Math.sin(t * 0.17) * 0.4;
        round.position.y = Math.sin(t * 0.5) * 0.16;
      });
    },

    // A clam as large as a boat opens up, and what it has can be seen from everywhere.
    signal(kit) {
      kit.pulse('waiting', 3.4, [0, 0.12, 0]);
      for (const [angle, size] of [[0.2, 0.5], [1.4, 0.42], [2.7, 0.52], [4, 0.5], [5.2, 0.44]]) kit.ball('rock', [size, size * 0.7, size], spot(angle, 0.75, 0), { detail: 0, turn: angle });
      kit.group({ at: [0, 0.34, 0], turn: FRONT }, () => {
        kit.group({ at: [0, 0.06, -1.05], tilt: 0.02 }, () => scallop(kit, 'clam', 2.2, { ribs: 7, spread: 1.9, thick: 0.13 }));
        for (let i = 0; i < 9; i++) kit.ball('lip', [0.3, 0.13, 0.19], spot(TURN + (i / 8 - 0.5) * 1.85, 1.84, 0.33).map((v, k) => v + [0, 0, -1.05][k]), { turn: (0.5 - i / 8) * -1.85, detail: 0, shade: 0.94 + (i % 2) * 0.12 });
        kit.ball('waiting', 0.62, [0, 0.88, 0.02], { glow: 0.94, smooth: true, detail: 2 });
        kit.ball('pearl', 0.11, [-0.25, 1.4, 0.24], { detail: 0, glow: 1 });
        kit.moving({ at: [0, 0.3, -1.05] }, shell => scallop(shell, 'clam', 2.25, { ribs: 7, spread: 1.9, thick: 0.13 }), (shell, t) => {
          shell.rotation.x = -1.16 + Math.sin(t * 0.8) * 0.13;
        });
      });
      kit.ray('waiting', [8.5, 2.8], [0, 1.2, 0], { tilt: -TURN + 0.001, strength: 1.5, day: 0.85 });
      kit.light('flame', 5.6, [0, 1.3, 0], { strength: 1.16, halo: 3.4, day: 0.32, flicker: 0.05 });
      kit.smoke('waiting', [0, 1.6, 0], { size: 0.2, height: 6.6, count: 10, speed: 0.1, glow: 0.95 });
    },

    // Jellyfish on strings. They came for the party.
    bunting(kit) {
      const guests = [[-2.3, 2.5, 3.3, 0.5], [-0.6, 3.2, 4.1, 0.6], [1.5, 3.1, 3.2, 0.5], [2.9, 1.8, 4.2, 0.58], [3.2, 0, 3.3, 0.5]];
      guests.forEach(([x, z, y, size], i) => {
        kit.group({ at: [x, 0.001, z], sway: 0.03 }, () => {
          kit.bar('rope', [0, 0, 0], [0, y - size * 0.3, 0], 0.05);
          kit.group({ at: [0, y, 0] }, () => jelly(kit, 'ready', size, { glow: 0.85, heart: 'cream' }));
        });
        kit.ball('stone', [0.24, 0.16, 0.24], [x, 0.04, z], { detail: 0 });
        kit.light('ready', 2.4, [x, y - 0.1, z], { strength: 0.42, halo: size * 3.4, day: 0.15 });
        const next = guests[i + 1];
        if (!next) return;
        const [from, to] = [[x, 2.1, z], [next[0], 2.1, next[1]]];
        rope(kit, from, to, 0.4);
        for (let k = 1; k < 5; k++) {
          const at = between(from, to, k / 5);
          at[1] -= Math.sin((k / 5) * Math.PI) * 0.4 + 0.1;
          kit.ball(k % 2 ? 'ready' : 'pearl', 0.13, at, { detail: 0, glow: k % 2 ? 0.9 : 0.4 });
        }
      });
      kit.light('ready', 4.4, [0.4, 1, 3.1], { strength: 0.42, day: 0.05 });
    },

    // Found, and claimed.
    flag(kit) {
      kit.group({ at: [2.1, 0, 2.1] }, () => {
        kit.spun('rock', [[0.9, 0], [0.7, 0.24], [0.3, 0.42], [0, 0.46]], [0, 0, 0], { sides: 9 });
        limb(kit, 'driftwood', [0, 0.3, 0], [0.04, 4.6, -0.04], [0.11, 0.08]);
        kit.flag('done', [1.6, 1.5], [0.08, 2.9, -0.06], { turn: FRONT });
        kit.group({ at: [0.04, 4.55, -0.04], turn: FRONT }, () => {
          // A trident.
          kit.bar('gold', [-0.3, 0.16, 0], [0.3, 0.16, 0], 0.09, { glow: 0.4 });
          for (const x of [-0.3, 0, 0.3]) kit.cone('gold', [0.08, x ? 0.42 : 0.6], [x, 0.16, 0], { sides: 4, glow: 0.4 });
        });
        kit.light('done', 3, [0, 2, 0], { strength: 0.5, day: 0 });
        kit.group({ at: [-1.35, 0, 0.62], turn: FRONT, scale: 0.72 }, () => chest(kit, 0.8));
      });
    },

    // A boat that did not make it.
    ruin(kit, { level, state }) {
      const size = 0.84 + level * 0.05;
      kit.shade([5, 4.4], [0.1, 0.05, 0.1], 0.5);
      kit.post('path', [2.2, 0.06], [0, 0, 0], { sides: 13, shade: 0.9 });
      kit.group({ turn: FRONT + 0.12, scale: size, at: [-0.1, 0, -0.1], lean: 0.1, tilt: -0.22 }, () => {
        chain(kit, 'beam', [[[-2.2, 1.35, 0], 0.09], [[-1.75, 0.5, 0], 0.13], [[-0.9, 0.12, 0], 0.15], [[0.8, 0.1, 0], 0.15], [[1.7, 0.4, 0], 0.13], [[2.1, 1.1, 0], 0.1]]);
        for (let i = 0; i < 8; i++) {
          const x = -1.55 + i * 0.44;
          const wide = Math.cos((x + 0.05) * 0.72) * 1.05;
          for (const side of [-1, 1]) {
            const tall = side < 0 ? 1.5 : [1.2, 0.7, 1.3, 1.45, 0.6, 1.2, 0.9, 1.1][i];
            chain(kit, 'wood', [[[x, 0.12, 0], 0.09], [[x, 0.26, side * wide * 0.66], 0.085], [[x, tall * 0.55, side * wide], 0.07], [[x + 0.02, tall, side * wide * 1.02], 0.045]], { sides: 5 });
          }
        }
        // What is left of its planks.
        for (const [x, y, long, z, tilt] of [[-0.4, 0.42, 2.3, -0.86, 0.72], [0.2, 0.84, 2.5, -1.04, 0.2], [-0.7, 1.22, 1.6, -1.06, 0], [-0.7, 0.34, 1.7, 0.78, -0.72], [0.9, 0.66, 0.9, 0.98, -0.3]]) kit.box('wood', [long, 0.3, 0.07], [x, y, z], { tilt, lean: 0.03, shade: 0.86 });
        limb(kit, 'driftwood', [0.35, 0.1, 0], [-0.25, 2.9, -0.3], [0.13, 0.09]);
        kit.bar('driftwood', [-0.95, 2.2, -0.05], [0.8, 2.36, -0.4], 0.09);
        kit.slab('canvas', [[-0.8, 0], [0.55, 0], [0.2, 0.95], [-0.5, 0.7]], 0.05, [-0.08, 2.24, -0.2], { tilt: TURN - 0.1, shade: 0.9 });
      });
      kit.group({ at: [1.5, 0.02, -1.6] }, () => redCoral(kit, 0.9));
      kit.group({ at: [-1.9, 0, 0.9] }, () => grass(kit, 0.9));
      if (state !== 'failed') return;
      for (const [x, z, turn] of [[2.35, 1.35, 0.95], [0.75, 2.6, 0.2]]) {
        kit.group({ at: [x, 0, z], turn }, () => {
          // Two buoys and a board between them.
          for (const side of [-0.92, 0.92]) {
            kit.spun('failed', [[0.24, 0], [0.34, 0.2], [0.24, 0.5], [0.07, 0.94], [0, 1]], [side, 0, 0], { sides: 9, glow: 0.4 });
            kit.spun('canvas', [[0.3, 0], [0.24, 0.13]], [side, 0.4, 0], { sides: 9 });
            kit.ball('failed', 0.1, [side, 1.06, 0], { detail: 0, glow: 1, blink: 0.4 });
          }
          for (const [y, tall] of [[0.64, 0.2], [0.3, 0.2]]) kit.box('failed', [1.66, tall, 0.08], [0, y, 0.04], { glow: 0.45, lean: 0.03 });
        });
      }
      kit.light('failed', 3.4, [1.8, 0.8, 2.2], { strength: 0.6, day: 0.05 });
    },

    home(kit, { awake }) {
      kit.shade([1.7, 1.7], [0, 0.05, 0], 0.32);
      const glow = awake ? 'light' : false;
      const shelter = kit.pick(['shell', 'tent', 'boat']);
      if (shelter === 'shell') {
        // The shell of a snail that moved out.
        kit.group({ lean: -0.12 }, () => {
          kit.spun('crew', [[0.54, 0], [0.64, 0.2], [0.58, 0.44], [0.38, 0.62]], [0, 0, 0], { sides: 11 });
          kit.spun('cream', [[0.61, 0], [0.665, 0.05], [0.6, 0.12]], [0, 0.3, 0], { sides: 11 });
          kit.spun('crew', [[0.4, 0], [0.43, 0.14], [0.26, 0.36]], [0.02, 0.56, 0], { sides: 10, shade: 1.08 });
          kit.spun('crew', [[0.26, 0], [0.24, 0.1], [0, 0.42]], [0.04, 0.86, 0], { sides: 9, shade: 1.16 });
        });
        kit.post('cream', [0.34, 0.2, 0.3], [0, 0.26, 0.5], { tilt: TURN, sides: 10 });
        kit.post('dark', [0.24, 0.04], [0, 0.26, 0.69], { tilt: TURN, sides: 10, lit: glow });
      } else if (shelter === 'tent') {
        // Two halves of a scallop make a tent.
        for (const side of [-1, 1]) kit.group({ at: [side * 0.52, 0, -0.06], turn: -side * TURN, tilt: -TURN + 0.46 }, () => scallop(kit, 'crew', 1.14, { ribs: 5, spread: 1.4, thick: 0.1, detail: 0 }));
        kit.gable('dark', [0.92, 0.84, 0.84], [0, 0, 0], { turn: TURN, lit: glow });
        kit.ball('pearl', 0.09, [0, 1.04, 0.12], { detail: 0, lit: awake ? 'light' : false });
      } else {
        // A rowing boat, keel up.
        kit.group({ scale: [1, 1, 1.24], at: [0, 0, -0.08] }, () => {
          kit.dome('crew', [0.6, 0.66], [0, 0.1, 0], { sides: 12 });
          kit.post('cream', [0.64, 0.12], [0, 0, 0], { sides: 12 });
        });
        kit.bar('wood', [0, 0.74, -0.5], [0, 0.74, 0.32], 0.1);
        kit.post('wood', [0.4, 0.12], [0, 0.24, 0.58], { tilt: TURN, sides: 11 });
        kit.post('dark', [0.27, 0.05], [0, 0.26, 0.68], { tilt: TURN, sides: 11, lit: glow });
      }
      kit.bar('driftwood', [0.76, 0, 0.44], [0.76, 0.62, 0.44], 0.06);
      kit.ball('light', [0.1, 0.12, 0.1], [0.76, 0.7, 0.44], { detail: 0, lit: awake });
      if (awake) kit.light('light', 1.7, [0.4, 0.5, 0.7], { strength: 0.9, halo: 0.42, day: 0 });
    },

    worker(kit, { role, index }) {
      if (role === 'clearer') return crab(kit);
      if (role === 'reviewer') {
        // Sheila looks at everything twice.
        orc(kit, { suit: 'reviewing', braids: true });
        kit.bar('wood', [0.24, 0.3, 0.16], [0.28, 0.54, 0.28], 0.05);
        kit.ring('brass', [0.14, 0.06], [0.29, 0.67, 0.33], { tilt: TURN, sides: 10 });
        return;
      }
      orc(kit, { suit: 'crew', hat: ['helmet', 'mask', undefined][index] });
      if (index === 0) kit.box('wood', [0.09, 0.09, 1], [0.24, 0.54, 0.04]);
      if (index === 1) kit.box('roof', [0.32, 0.22, 0.22], [0, 0.24, 0.27], { round: 0.04 });
      if (index === 2) {
        kit.bar('wood', [0.27, 0.16, 0.2], [0.27, 0.84, 0.08], 0.055);
        kit.box('iron', [0.17, 0.18, 0.3], [0.27, 0.8, 0.08]);
      }
    },

    // The clearing crew comes on the back of a turtle.
    wagon(kit, { cargo }) {
      kit.moving({ at: [0, 0.1, 0], scale: 1.12 }, body => turtle(body), (body, t) => {
        body.rotation.x = Math.sin(t * 1.7) * 0.03;
        body.position.y = Math.sin(t * 1.7) * 0.05;
      });
      kit.group({ at: [0, 0.5, -0.05] }, () => {
        kit.spun('driftwood', [[0.42, 0], [0.56, 0.1], [0.6, 0.34], [0.52, 0.34], [0.46, 0.12], [0, 0.1]], [0, 0, 0], { sides: 9 });
        kit.ring('vest', [0.57, 0.12], [0, 0.34, 0], { sides: 9 });
        limb(kit, 'driftwood', [0, 0, 0.5], [0, 0.95, 0.66], [0.05], { sides: 5 });
        lamp(kit, [0, 0.62, 0.86], 0.85);
        if (cargo === 'rubble') {
          for (let i = 0; i < 8; i++) {
            const [x, , z] = spot(i * 2.4, 0.08 + (i % 3) * 0.15);
            kit.post(['wood', 'rock', 'driftwood', 'canvas'][i % 4], [0.1, 0.52], [x, 0.16 + (i > 3 ? 0.14 : 0), z], { turn: i, tilt: 1, sides: 5 });
          }
        } else if (cargo === 'keepsake') {
          kit.group({ at: [0, 0.1, 0], scale: 0.8 }, () => kit.part('keepsake', { index: 0 }));
        } else {
          kit.bar('wood', [0.12, 0.2, 0.2], [0.42, 0.95, 0.1], 0.06);
          kit.bar('wood', [-0.12, 0.2, 0.1], [-0.4, 0.9, 0.2], 0.06);
          kit.box('iron', [0.34, 0.1, 0.1], [0.42, 0.92, 0.1], { lean: 0.4 });
        }
      });
      kit.light('light', 2.6, [0, 1.1, 0.9], { strength: 0.8, halo: 1.1, day: 0.1 });
    },

    // Those who are only passing by.
    roamer(kit, { index }) {
      const who = index % 5;
      if (who === 0) {
        // No larger than this, or it hides a whole run while it passes.
        kit.group({ scale: 0.8 }, () => humpback(kit));
        kit.group({ at: [1.6, -0.4, -1], scale: 0.32, turn: 0.1 }, () => humpback(kit));
      } else if (who === 1) {
        kit.group({ scale: 0.85 }, () => manta(kit));
      } else if (who === 2) {
        for (let i = 0; i < 14; i++) {
          const [x, , z] = spot(i * 2.4, 0.42 * Math.sqrt(i));
          kit.group({ at: [x, kit.random(-0.6, 0.6), z * 1.5], scale: kit.random(0.62, 0.95) }, () => butterflyfish(kit));
        }
      } else if (who === 3) {
        turtle(kit);
        for (const [x, y, z] of [[1.3, -0.3, -0.8], [1.6, 0, -1.3], [1.1, 0.2, -1.6]]) kit.group({ at: [x, y, z], scale: 0.6 }, () => butterflyfish(kit));
      } else {
        for (const [x, y, z, size] of [[0, 0, 0, 0.7], [1.3, 0.8, -0.6, 0.46], [-1.1, -0.5, 0.7, 0.52], [0.4, 1.4, 1.2, 0.36]]) {
          kit.group({ at: [x, y, z], tilt: 0.2 }, () => jelly(kit, 'nettle', size, { glow: 0.5 }));
        }
        kit.light('gleam', 4, [0, 0, 0], { strength: 0.5, halo: 3, day: 0 });
      }
    },
  },
};
