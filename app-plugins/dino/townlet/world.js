// Dino: slabs of basalt in a lake of lava. In the middle of town the rex stands
// over its caldera, and what merged today is kept around it.
import { solid } from '/js/townlet-draft.js';
import { dapple } from '/js/townlet-ground.js';
import {
  chain, egg, FRONT, flyerBody, flyerWing, hatchling, limb, LONG_NECK, longNeck, longNeckBody, orc, REX_HIPS, REX_NECK, rexBody, rexHead,
  rexJaw, rexTail, skull, spot, TAU, TURN,
} from './cast.js';
import { bone, halls, lamp, nest, plans } from './halls.js';
import { cycad, large, small, treeFern, yard } from './wild.js';

/** The lava lies this far below the slabs. */
const LAVA = -0.85;

/** How high the scaffolding has to reach at each level. */
const builtTo = [1.5, 2.4, 3, 3.6, 4];

function drawHall(kit, { level, busy, state }, kind) {
  if (state === 'planning') return solid(kit, plans[kind]);
  kit.shade([5.2, 5.2], [0.2, 0.05, 0.2], 0.45);
  halls[kind](kit, level, busy);
  if (!busy) return;
  kit.light('light', 4.6, [0.6, 1, 2.6], { strength: 0.85, day: 0 });
  kit.light('light', 4.2, [2.7, 1, 0], { strength: 0.75, day: 0 });
}

export const agents = {
  backdrop: time => `url("${new URL(time === 'day' ? '../caldera-day.webp' : '../caldera.webp', import.meta.url)}") center -145% / 100% 74% no-repeat`,
  night: { water: '#281722', hide: '#9379a9' },
  // The small round islands in Agents have room for the original halls only.
  hall(kit, place) {
    drawHall(kit, place, kit.pick([0, 1, 2]));
  },
  edge(kit) {
    for (let i = 0; i < 3; i++) kit.post('rock', [.7, kit.random(.6, 1.9)], spot(i * 2.1, .81, -.68), { sides: 6 });
  },
  ground(kit, { centre }) {
    kit.post('rock', [4.1, 1.16], [0, -1.17, 0], { sides: 12 });
    kit.post('lava', [4.37, .14], [0, -.76, 0], { sides: 12, glow: .95 });
    for (let i = 0; i < 24; i++) {
      const a = i * TAU / 24;
      const h = kit.random(.54, .98);
      kit.post(i % 3 ? 'stone' : 'rock', [.6, h], spot(a, 3.88, -.66), { sides: 6, turn: a });
      if (i % 5) continue;
      const at = spot(a, 4, h - .66);
      kit.cone('ember', [.16, .58], at, { glow: 1 });
      kit.light('lava', 2.6, at, { strength: .6, halo: 1.6, day: .26 });
    }
    if (centre) return;
    kit.group({ at: [-3.12, 0, 1.63] }, () => treeFern(kit, 1.32));
    kit.group({ at: [1.63, 0, -3.12] }, () => cycad(kit, 1.2));
    kit.group({ at: [3.3, 0, .56], turn: -.35 }, hatchling);
  },
};

export default {
  around: 'water',
  air: { day: 'dust', night: 'sparks' },
  travel: { wagon: 'air', roamer: 'road' },
  light: { from: [-0.42, 0.78, 0.58], sky: 1.08 },
  day: {
    ground: '#b59782', ash: '#948185', meadow: '#848e55', soil: '#443543', rock: '#6b5c70', cinder: '#925959', sand: '#e3be92', path: '#dab691',
    leaf: ['#57925c', '#288477', '#aabc4c', '#e57741'], trunk: '#664539', crop: '#d9b26a', flower: ['#ff8f6b', '#f6e3a8', '#d9a6e0'],
    water: '#8e291b', shallow: '#ff731b', deep: '#3a2530', foam: '#ffce62',
    wall: '#e2c59b', beam: '#573a31', wood: '#a06f4b', stone: '#a5929a', door: '#5a3128', glass: '#4a3a44', metal: '#5c5561',
    roof: ['#8d72c4', '#4f93b5', '#cf5a38', '#6f9a52'], cloth: ['#f0dcb4', '#c4814f', '#e0b27c'],
    skin: ['#7db548', '#6aa142', '#93c15c', '#5e9340'], vest: '#ff8a35',
    light: '#ffc766', flame: '#ff7a24', ember: '#ffd56b', smoke: '#d8ccca', sun: '#fff0dc', sky: '#e3d8ea', haze: '#ecdfd6', accent: '#f0803c',
    // The accent of the theme is as orange as a run that needs you, and its yellow is close to that. So work is blue and a plan a clearer yellow, by night too
    working: '#8ab0ff', planning: '#ffd23f',
    // Of its own
    hide: '#78699f', belly: '#e5b597', plate: '#ff6730', honey: '#ffbd57', soot: '#221a26', ivory: '#f7ecd2', maw: '#3a1c28', tongue: '#d96855',
    calm: ['#a48ad2', '#74a9cc', '#8fae78'], cool: '#74a9cc', wing: '#9b7f97', hair: '#5a3a29', lava: '#ff7a26', amber: '#f2a03a', gem: '#b98cf0',
    spring: ['#d9743a', '#e8b64a', '#7fb58a', '#3fb3b8', '#2380a3'], plan: '#ffd873',
  },
  night: {
    ground: '#514151', ash: '#413851', meadow: '#415646', soil: '#2c1f2c', rock: '#51405a', cinder: '#823d45', sand: '#675058', path: '#735658',
    leaf: ['#357959', '#28716c', '#728742', '#aa542b'], trunk: '#493038', crop: '#906342', flower: ['#de6748', '#e2c582', '#8a6694'],
    water: '#631317', shallow: '#ff5914', deep: '#170e1c', foam: '#ffc363', haze: '#160f20', sky: '#a3a5db', sun: '#d7cbff', smoke: '#756477',
    wall: '#8a7258', beam: '#2c1e1b', wood: '#5d422f', stone: '#4b4150', door: '#38201b', glass: '#1c151c', metal: '#38333e',
    roof: ['#54427d', '#2c5b75', '#8a3a26', '#42602f'], cloth: ['#9a8a6c', '#74502f', '#8d6d4a'],
    skin: ['#5a8a3a', '#4c7a35', '#6b9446', '#44702f'], hide: '#736799', belly: '#c38f75', ivory: '#d3bf9e', maw: '#1c0d14', tongue: '#8a4438',
    calm: ['#8971b9', '#5589ad', '#739665'], cool: '#5589ad', wing: '#895e79', hair: '#38261d', soot: '#120d14',
    spring: ['#8a4722', '#94702b', '#46705a', '#278f94', '#105984'], working: '#8ab0ff', planning: '#ffd23f',
  },
  parts: {
    ground(kit, { wild }) {
      const surface = wild ? kit.pick(['rock', 'meadow', 'ash', 'cinder']) : 'ground';
      kit.tile('soil', 1.1, -1.2, { grow: -0.1 });
      kit.tile(surface, 0.34, -0.34, { grow: 0.02, round: 0.1, shade: kit.random(0.9, 1.06) });
      // A seam opens between two columns. Leave a gap in the lower shelf for its spill.
      const split = kit.pick([0, 1, 2]);
      for (let side = 0; side < 3; side++) {
        const angle = side * Math.PI / 3;
        kit.group({ at: spot(angle, 4.62), turn: -angle }, () => {
          const gap = side === split || (wild && kit.chance(0.4)) ? kit.pick([-2, -1, 1, 2]) : null;
          for (let i = 0; i < 6; i++) {
            const lip = gap !== null && Math.abs(i - 2.5 - gap) === 0.5;
            kit.post(lip ? 'cinder' : 'rock', [0.5, kit.random(0.82, lip ? 0.98 : 1.15)], [0, -1, (i - 2.5) * 0.88], { shade: kit.random(0.74, 1.18) });
          }
          for (let i = -2; i <= 2; i++) {
            if (i === gap || kit.chance(0.32)) continue;
            kit.post('soil', [0.48, kit.random(0.32, 0.78)], [0.64, -1, i * 0.88], { shade: kit.random(0.9, 1.4) });
          }
          if (gap === null) return;
          kit.group({ at: [0.22, 0, gap * 0.88], turn: -Math.sign(gap) * 0.22, scale: [kit.random(0.72, 1.14), 1, kit.random(0.66, 1.24)] }, () => {
            // A fork in the cooling crust narrows to a point inland.
            kit.slab('soil', [[0, -0.19], [-0.72, 0.18], [-0.58, 0.36], [0, 0.14]], 0.034);
            kit.slab('lava', [[0, -0.1], [-0.65, 0.21], [-0.58, 0.3], [0, 0.08]], 0.038, [0, 0, 0], { glow: 0.92 });
            kit.slab('lava', [[-0.56, 0.22], [-1.14, 0.04], [-1.21, 0.1], [-0.61, 0.3]], 0.036, [0, 0, 0], { glow: 0.76 });
            kit.slab('plate', [[-1.11, 0.04], [-1.87, 0.39], [-1.15, 0.13]], 0.034, [0, 0, 0], { glow: 0.61 });
            kit.slab('plate', [[-0.58, 0.23], [-0.89, 0.86], [-0.51, 0.24]], 0.036, [0, 0, 0], { glow: 0.56 });
            kit.bar('lava', [0, 0, 0], [0.42, LAVA, 0.06], 0.18, { glow: 0.84 });
            kit.bar('ember', [0.08, 0.04, 0], [0.5, LAVA, 0.06], 0.06, { glow: 0.95 });
            kit.post('lava', [0.29, 0.08, 0.19], [0.44, LAVA - 0.035, 0.06], { sides: 5, glow: 0.72 });
          });
        });
      }
      for (let i = 0; i < 4; i++) dapple(kit, surface, i, kit.random(1.25, 2.1), spot(kit.random(0, TAU), kit.random(1, 2.6)), { shade: kit.random(0.79, 1.15), turn: i });
      // Grass takes root in little pockets of moss, clear of the doors.
      const start = kit.random(0, TAU);
      for (let i = 0; i < (wild ? 4 : 2); i++) {
        const at = spot(start + i * TURN + kit.random(-0.45, 0.45), kit.random(3, 3.55));
        const size = kit.random(0.8, 1.15);
        kit.group({ at, turn: i, scale: [size, 1, size] }, () => {
          dapple(kit, 'meadow', i, 0.73, [0, 0, 0], { from: 0.024, shade: 0.92 });
          dapple(kit, 'meadow', i, 0.49, [0.6, 0, 0.28], { from: 0.026, sides: 5, shade: 1.16 });
          for (const j of [-1, 0, 1]) kit.cone(`leaf.${j + 1}`, [0.14, kit.random(0.36, 0.68)], [j * 0.14, 0, 0], { sides: 3, lean: -j * 0.56 });
          if (i % 2) kit.cone('flower.1', [0.11, 0.27], [0.44, 0.09, 0.22], { sides: 4, lean: -0.45 });
        });
      }
    },

    // Somebody large lay down across the gap, long ago.
    bridge(kit, { length }) {
      const [from, to] = [-0.72, length + 0.72];
      const at = share => from + share * (to - from);
      for (let i = 0; i < 9; i++) kit.box('ivory', [0.62, 0.15, 0.25], [0, -0.04, at((i + 0.5) / 9)], { shade: 0.9 + (i % 2) * 0.12 });
      for (let i = 0; i < 11; i++) kit.box('wood', [0.98 + (i % 3) * 0.08, 0.07, 0.2], [(i % 2) * 0.04 - 0.02, 0.11, at((i + 0.5) / 11)], { shade: 0.88 + (i % 4) * 0.08 });
      for (let i = 0; i < 5; i++) {
        const [z, size] = [at(0.1 + i * 0.2), [0.8, 0.98, 1.06, 0.98, 0.8][i]];
        for (const side of [-1, 1]) {
          limb(kit, 'ivory', [side * 0.5, 0, z], [side * 0.92, 0.55 * size, z], [0.095, 0.075], { sides: 4 });
          limb(kit, 'ivory', [side * 0.92, 0.55 * size, z], [side * 0.74, 1.04 * size, z], [0.075, 0.025], { sides: 4 });
        }
      }
    },

    wild(kit, { room }) {
      kit.pick(room > 1.6 ? large : small)(kit);
    },

    landmark(kit) {
      kit.group({ turn: FRONT }, () => {
        // The broken rim of the caldera rises behind the rex.
        kit.post('soil', [2.55, 0.3], [0, 0, 0], { sides: 18 });
        kit.post('plate', [2.28, 0.05], [0, 0.29, -0.04], { sides: 18, glow: 0.85 });
        kit.post('lava', [1.91, 0.03], [-0.18, 0.32, -0.22], { sides: 13, glow: 0.95 });
        for (let i = 0; i < 26; i++) {
          const angle = (i / 26) * TAU;
          const back = Math.max(0, -Math.sin(angle));
          const tall = 0.48 + back * (1.82 - Math.cos(angle) * 0.63) + kit.random(-0.14, 0.38) * (0.4 + back);
          kit.post('rock', [0.39, tall, kit.random(0.26, 0.4)], spot(angle, 2.38), { shade: kit.random(0.92, 1.32) });
          if (back > 0.32) kit.post('soil', [0.48, tall + kit.random(0.24, 1.2), 0.34], spot(angle + 0.12, 2.88), { shade: kit.random(0.95, 1.38) });
        }
        // Lava fans out where it hits the pool. Keep the falls either side of the head.
        for (const [x, z, wide, drop] of [[-1.86, -0.3, 0.67, 1.96], [1.71, -0.42, 0.51, 1.25]]) {
          kit.group({ at: [x, 0.35, z], scale: [wide, 1, drop], tilt: -TURN - 0.34 }, () => {
            kit.slab('lava', [[-0.57, 0], [-0.33, 0.26], [-0.45, 0.86], [-0.31, 1], [0.27, 1], [0.38, 0.87], [0.2, 0.42], [0.52, 0]], 0.32, [0, 0, 0], { glow: 0.92 });
            kit.slab('ember', [[-0.37, 0], [-0.1, 0.22], [-0.24, 0.81], [0, 0.96], [0.06, 0.64], [0, 0.34], [0.26, 0]], 0.03, [0, -0.02, 0], { glow: 1 });
          });
          kit.ball('ember', [wide * 0.72, 0.09, wide], [x, 0.35, z], { detail: 0, glow: 0.88 });
          kit.ball('honey', [wide * 0.42, 0.06, wide * 0.64], [x * 0.89, 0.35, z + wide * 0.74], { detail: 0, glow: 0.87 });
        }
        kit.smoke('smoke', [1.6, 0.5, -1.2], { size: 0.36, height: 3.8, count: 5, speed: 0.07 });
        kit.smoke('ember', [-1.7, 0.35, -0.5], { size: 0.075, height: 3.4, count: 8, speed: 0.13, glow: 1 });
        kit.light('lava', 6.4, [0.96, 0.68, -0.3], { strength: 0.8, day: 0.16, flicker: 0.05 });
        kit.light('lava', 4, [-1.72, 1.1, -0.6], { strength: 0.82, halo: 3.6, day: 0.16, flicker: 0.05 });
        // The ledge, and who it belongs to.
        kit.slab('stone', [[-1.1, 1.95], [0.1, 2.4], [1.5, 2.15], [2.15, 1.2], [1.7, 0.1], [0.6, -0.45], [-0.7, -0.3], [-1.3, 0.7]], 0.62, [0, 0, 0], { round: 0.09, shade: 1.12 });
        kit.shade([2.85, 1.82], [0.14, 0.63, 0.61], 0.55);
        kit.group({ at: [0.16, 0.62, 0.64], turn: -0.68, scale: 1.58 }, () => {
          rexBody(kit);
          kit.moving({ at: REX_NECK }, head => rexHead(head, () => {
            head.moving({ at: [0, 0.08, 0.2] }, jaw => jaw.group({ at: [0, -0.08, -0.2] }, () => rexJaw(jaw)), (jaw, t) => {
              jaw.rotation.x = Math.max(0, Math.sin(t * 0.21)) ** 14 * 0.62;
            });
          }), (head, t) => {
            const yawn = Math.max(0, Math.sin(t * 0.21)) ** 14;
            head.rotation.set(Math.sin(t * 0.53) * 0.05 - 0.16 - yawn * 0.3, Math.sin(t * 0.17) * 0.42, Math.sin(t * 0.29) * 0.04);
          });
          kit.moving({ at: REX_HIPS }, rexTail, (tail, t) => {
            tail.rotation.set(Math.sin(t * 0.37) * 0.05, Math.sin(t * 0.61) * 0.26, 0);
          });
        });
        // Its nest, with one that could not wait.
        kit.group({ at: [1.5, 0.6, 1.3], scale: 0.72 }, () => {
          nest(kit, [0, 0, 0], 1);
          kit.group({ at: [0.42, 0.28, 0.1] }, () => egg(kit, 0.56));
          kit.group({ at: [-0.36, 0.28, -0.24] }, () => egg(kit, 0.6, 'calm.0'));
          kit.moving({ at: [-0.16, 0.24, 0.36], turn: 0.2, scale: 1.05 }, hatchling, (chick, t) => {
            chick.rotation.y = Math.sin(t * 0.43) * 0.5;
            chick.position.y = Math.max(0, Math.sin(t * 0.7)) ** 6 * 0.1;
          });
        });
      });
      // A flying one keeps watch.
      kit.moving({ at: [0, 8.4, 0] }, sky => {
        sky.group({ at: [4, 0, 0], turn: Math.PI, lean: 0.28, scale: 0.8 }, () => {
          flyerBody(sky);
          for (const side of [-1, 1]) {
            sky.moving({}, wing => flyerWing(wing, side), (wing, t) => {
              wing.rotation.z = side * (0.1 + Math.sin(t * 1.9) * 0.3 * (0.35 + 0.65 * Math.max(0, Math.sin(t * 0.23))));
            });
          }
        });
      }, (sky, t) => {
        sky.rotation.y = t * 0.16;
        sky.position.y = Math.sin(t * 0.3) * 0.3;
      });
    },

    // A column for every merge, the way the volcano raises them on project home, with a find on top.
    keepsake(kit, { index }) {
      const tall = kit.random(0.4, 0.62);
      kit.post('rock', [0.4, tall], [0, 0, 0], { shade: 1.05 });
      kit.post('soil', [0.26, tall * 0.62], [-0.44, 0, 0.1], { shade: 1.15 });
      kit.post('soil', [0.24, tall * 0.4], [0.34, 0, 0.32], { shade: 1.05 });
      kit.group({ at: [0, tall, 0] }, () => {
        if (index % 4 === 0) {
          // Someone who was caught in amber.
          kit.ball('amber', [0.3, 0.38, 0.27], [0, 0.34, 0], { clear: 0.36, glow: 0.4, detail: 1 });
          kit.ball('soot', [0.045, 0.13, 0.045], [0, 0.34, 0.04], { detail: 0, lean: 0.4 });
          for (const lean of [-0.9, 0.9, 2.2, -2.2]) kit.bar('soot', [0, 0.36, 0.05], [Math.sin(lean) * 0.17, 0.36 + Math.cos(lean) * 0.13, 0.08], 0.03);
        } else if (index % 4 === 1) {
          // An ammonite.
          for (const [radius, thick, x, y] of [[0.27, 0.17, 0, 0.34], [0.17, 0.14, 0.02, 0.35], [0.08, 0.1, 0.03, 0.36]]) kit.ring('ivory', [radius, thick], [x, y, radius * 0.1], { tilt: TURN - 0.3, sides: 12, shade: 1.1 - radius * 0.6 });
          kit.ball('gem', 0.07, [0.03, 0.37, 0.05], { detail: 0, glow: 0.7 });
        } else if (index % 4 === 2) {
          // A print of somebody who passed by.
          kit.group({ at: [0, -0.02, -0.06], tilt: -0.42 }, () => {
            kit.slab('stone', [[-0.42, -0.06], [-0.34, 0.08], [0.36, 0.08], [0.43, -0.06]], 0.92, [0, 0, 0], { shade: 1.14 });
            kit.ball('plate', [0.12, 0.14, 0.03], [0, 0.26, 0.09], { detail: 0, glow: 0.6 });
            for (const lean of [-0.52, 0, 0.52]) kit.ball('plate', [0.055, 0.2, 0.03], [-Math.sin(lean) * 0.27, 0.32 + Math.cos(lean) * 0.27, 0.09], { detail: 0, lean, glow: 0.6 });
          });
        } else {
          // An egg that turned to stone, with crystals in it.
          kit.group({ at: [0, 0.32, 0], tilt: -0.35 }, () => {
            kit.dome('soil', [0.36, 0.42], [0, 0, -0.04], { tilt: -TURN, sides: 9, shade: 1.25 });
            for (const [x, y, size] of [[0, 0, 0.32], [0.14, 0.1, 0.24], [-0.15, 0.06, 0.26], [0.06, -0.15, 0.22], [-0.09, -0.13, 0.2], [-0.03, 0.18, 0.22]]) kit.cone('gem', [0.075, size], [x, y, -0.06], { sides: 5, tilt: TURN, lean: -x, glow: 0.62 });
          });
        }
      });
      kit.light(index % 2 ? 'gem' : 'amber', 1.3, [0, 0.4, 0.4], { strength: 0.7, day: 0 });
    },

    // Pegs of bone and a grid of string, and the plan on the wall of a cave.
    site(kit) {
      const corners = [[-1.95, 1.8], [1.95, 1.8], [1.95, -1.95], [-1.95, -1.95]];
      kit.box('soil', [3.9, 0.05, 3.75], [0, 0.02, -0.075]);
      corners.forEach(([x, z], i) => {
        const [nx, nz] = corners[(i + 1) % 4];
        bone(kit, [x, 0, z], [x + 0.05, 0.78, z - 0.03], 0.085);
        kit.bar('crop', [x, 0.58, z], [nx, 0.58, nz], 0.045);
        kit.bar('plan', [x, 0.09, z], [nx, 0.09, nz], 0.07, { glow: 0.55 });
      });
      kit.group({ at: [2.2, 0, 2], turn: FRONT + 0.1, tilt: -0.3 }, () => {
        kit.slab('stone', [[-0.86, 0.1], [0.8, 0.1], [0.9, -0.14], [-0.92, -0.14]], 1.32, [0, -0.06, 0], { shade: 0.94 });
        kit.slab('stone', [[-0.6, 0.11], [0.5, 0.11], [0.56, -0.14], [-0.66, -0.14]], 1.52, [0, -0.06, 0], { shade: 0.98 });
        const line = (from, to) => kit.bar('plan', [...from, 0.12], [...to, 0.12], 0.06, { glow: 0.8 });
        line([-0.42, 0.3], [-0.42, 0.72]);
        line([-0.42, 0.72], [-0.1, 1.08]);
        line([-0.1, 1.08], [0.22, 0.72]);
        line([0.22, 0.72], [0.22, 0.3]);
        line([-0.42, 0.3], [0.22, 0.3]);
        kit.post('plan', [0.11, 0.04], [0.5, 1, 0.12], { tilt: TURN, sides: 7, glow: 0.8 });
      });
      limb(kit, 'beam', [3, 0, 1.2], [2.95, 0.95, 1.25], [0.06]);
      kit.ball('flame', [0.09, 0.16, 0.09], [2.95, 1.08, 1.25], { detail: 0, glow: 1 });
      kit.light('plan', 2.8, [2.45, 0.9, 2.15], { strength: 0.8, halo: 0.6, day: 0 });
      for (let i = 0; i < 6; i++) kit.post(i % 2 ? 'rock' : 'stone', [0.24, 1.3], [-2.6 + (i % 3) * 0.44 + (i > 2 ? 0.22 : 0), i > 2 ? 0.58 : 0.2, 1.95], { tilt: TURN, shade: 0.94 + i * 0.03 });
    },

    hall(kit, place) {
      // The ground seed belongs to the map, the hall seed to the run. Pick the
      // whole layout here, in the same order for a plan and all five levels.
      const family = kit.pick([0, 1, 2]);
      const surface = kit.pick(['meadow', 'sand', 'cinder', 'ash']);
      const kind = family + kit.pick([0, 3, 6]);
      const side = kit.pick([-1, 1]);
      const offset = side * kit.random(0.12, 0.39);
      const turn = (kind < 3 ? 0 : FRONT) + kit.random(-0.31, 0.31);
      const height = kit.random(0.91, 1.09);
      if (place.state !== 'planning') kit.group({ at: [0.8, 0, 0.8], turn: FRONT }, () => yard(kit, surface, side));
      kit.group({ at: [-offset, 0, offset], turn, scale: [1, height, 1] }, () => drawHall(kit, place, kind));
    },

    // A long-neck lifts the heavy things. It is as tall as the hall needs.
    works(kit, { level }) {
      const top = builtTo[level - 1];
      for (const x of [-1.7, -0.5, 0.7]) {
        for (const z of [2.05, 2.55]) kit.bar('wood', [x, 0, z], [x + 0.05, top + 0.3, z], 0.09, { sides: 5, shade: 0.9 });
      }
      for (let y = 0.9; y < top; y += 1.05) {
        kit.box('crop', [2.75, 0.07, 0.62], [-0.5, y, 2.3], { shade: 0.96 });
        kit.bar('ivory', [-1.72, y + 0.45, 2.55], [0.74, y + 0.45, 2.55], 0.06);
        kit.bar('ivory', [-0.5, y - 0.85, 2.58], [0.7, y, 2.58], 0.06);
      }
      kit.group({ at: [2.6, 0, -2.05], turn: -FRONT + 0.16, scale: 1.06 }, () => {
        longNeckBody(kit);
        // The one who tells it where to go.
        kit.box('roof', [0.86, 0.1, 0.72], [0, 1.78, -0.06], { round: 0.04 });
        for (const side of [-1, 1]) kit.box('roof', [0.08, 0.5, 0.6], [side * 0.56, 1.32, -0.06], { lean: side * 0.24, shade: 0.9 });
        kit.group({ at: [0, 1.84, -0.12], scale: 0.86 }, () => orc(kit, { suit: 'vest' }));
        const long = Math.max(2.3, top * 0.86 + 0.5);
        const lift = t => Math.sin(t * 0.33);
        kit.moving({ at: LONG_NECK }, neck => {
          const [, y, z] = longNeck(neck, long);
          neck.moving({ at: [0, y - 0.1, z + 0.42] }, load => {
            load.bar('crop', [0, 0, 0], [0, -0.95, 0], 0.045);
            for (const side of [-1, 1]) load.bar('crop', [0, -0.6, 0], [0, -1.02, side * 0.36], 0.035);
            load.post('stone', [0.24, 1.1], [0, -1.24, -0.55], { tilt: TURN });
          }, (load, t) => {
            load.rotation.x = -lift(t) * 0.26 - 0.1 + Math.sin(t * 0.9) * 0.05;
            load.rotation.y = Math.sin(t * 0.4) * 0.3;
          });
        }, (neck, t) => {
          neck.rotation.x = 0.1 + lift(t) * 0.26;
          neck.rotation.y = Math.sin(t * 0.165) * 0.34;
        });
      });
    },

    // The skull of a rex on its own back bone, with a light where its bite was.
    tower(kit) {
      kit.shade([2.7, 2.7], [0, 0.05, 0], 0.42);
      for (const [angle, far, tall, wide] of [[0.3, 0.62, 0.5, 0.42], [1.3, 0.6, 0.72, 0.4], [2.4, 0.62, 0.42, 0.42], [3.6, 0.6, 0.9, 0.42], [5, 0.62, 0.6, 0.42]]) kit.post('rock', [wide, tall], spot(angle, far), { shade: 0.86 + tall * 0.25 });
      for (let i = 0; i < 8; i++) {
        const [y, size] = [0.3 + i * 0.42, 1 - i * 0.055];
        kit.post('ivory', [0.36 * size, 0.33, 0.31 * size], [0, y, 0], { sides: 8, shade: 0.92 + (i % 2) * 0.1 });
        // This still shows when a label hides the skull.
        kit.post('reviewing', [0.29 * size, 0.1], [0, y + 0.33, 0], { sides: 8, glow: 0.85 });
        kit.group({ at: [0, y + 0.18, 0], turn: FRONT + (i % 2) * 0.24 }, () => {
          for (const side of [-1, 1]) limb(kit, 'ivory', [side * 0.24 * size, 0, 0], [side * 0.66 * size, 0.2, -0.05], [0.09, 0.03], { sides: 5 });
          limb(kit, 'ivory', [0, 0, -0.24], [0, 0.18, -0.62 * size], [0.09, 0.03], { sides: 5 });
        });
      }
      kit.light('reviewing', 2.8, [0, 3.9, 0], { strength: 0.7, halo: 1.9, day: 0.3 });
      kit.moving({ at: [0, 3.66, 0] }, head => {
        head.group({ scale: 1.12 }, () => skull(head, 'reviewing', 0.5));
        head.ray('reviewing', [11, 3.4], [0, 0.3, 0.5], { tilt: 0.39, strength: 1.5, day: 0.55 });
      }, (head, t) => {
        head.rotation.y = t * 0.42;
      });
    },

    // A small volcano that goes off, and a column above it that nobody can miss.
    signal(kit) {
      kit.pulse('waiting', 3.4, [0, 0.12, 0]);
      kit.spun('soil', [[1.3, 0], [1, 0.3], [0.7, 0.86], [0.54, 1.34], [0.42, 1.38], [0.34, 1.2], [0, 1.2]], [0, 0, 0], { sides: 9, shade: 1.12 });
      kit.post('ember', [0.4, 0.05], [0, 1.24, 0], { sides: 9, glow: 1 });
      for (const [angle, wide] of [[0.15, 0.2], [0.95, 0.27], [1.75, 0.18]]) {
        [[0.46, 1.36], [0.62, 0.96], [0.9, 0.4], [1.3, 0.05]].reduce((from, to, i) => {
          kit.bar('waiting', spot(angle + (i % 2) * 0.05, from[0] + 0.03, from[1]), spot(angle + ((i + 1) % 2) * 0.05, to[0] + 0.03, to[1]), wide, { glow: 0.95 });
          return to;
        });
        kit.post('waiting', [wide * 1.3, 0.05], spot(angle, 1.38), { sides: 7, glow: 0.95 });
      }
      kit.fire([0, 1.1, 0], 1.7);
      kit.light('light', 9, [0, 2, 0], { strength: 1.15, day: 0.28, flicker: 0.12 });
      kit.smoke('ember', [0, 1.4, 0], { size: 0.13, height: 2.6, count: 6, speed: 0.34, glow: 1 });
      kit.smoke('waiting', [0, 2.6, 0], { size: 0.6, height: 6.4, count: 11, speed: 0.08, glow: 0.45 });
    },

    // Eggs with a light in them, strung from tusk to tusk.
    bunting(kit) {
      const poles = [[-2.1, 2.6], [0.4, 3.1], [2.9, 2.5], [3, 0.1]];
      poles.forEach(([x, z], i) => {
        const [ox, , oz] = spot(Math.atan2(z, x), 0.34);
        chain(kit, 'ivory', [[[x, 0, z], 0.19], [[x + ox, 0.9, z + oz], 0.15], [[x + ox * 0.9, 1.8, z + oz * 0.9], 0.1], [[x, 2.5, z], 0.02]], { sides: 6 });
        kit.ball('ready', 0.19, [x, 2.54, z], { detail: 0, glow: 0.8 });
        const next = poles[i + 1];
        if (!next) return;
        let last = [x + 0.08, 2.15, z];
        for (let k = 1; k <= 6; k++) {
          const share = k / 6;
          const to = [x + (next[0] - x) * share + 0.08, 2.15 - Math.sin(share * Math.PI) * 0.42, z + (next[1] - z) * share];
          kit.bar('crop', last, to, 0.04);
          last = to;
          if (k === 6) continue;
          if (k % 2) {
            kit.group({ at: to, sway: 0.08 }, () => kit.ball('ready', [0.21, 0.28, 0.21], [0, -0.27, 0], { detail: 1, glow: 0.9 }));
            kit.light('ready', 2, [to[0], 1.4, to[2]], { strength: 0.7, halo: 0.7, day: 0.05 });
          } else {
            kit.group({ at: to, sway: 0.1 }, () => kit.cone('ivory', [0.075, 0.36], [0, 0, 0], { sides: 5, tilt: Math.PI }));
          }
        }
      });
      kit.light('ready', 4.4, [0.4, 1, 3.1], { strength: 0.6, day: 0.05 });
    },

    // It hatched.
    flag(kit) {
      kit.group({ at: [2.1, 0, 2.1] }, () => {
        for (const [angle, far, tall] of [[0.2, 0.3, 0.3], [2.3, 0.3, 0.22], [4.4, 0.3, 0.36]]) kit.post('rock', [0.36, tall], spot(angle, far));
        bone(kit, [0, 0.2, 0], [0.05, 4.5, -0.05], 0.1);
        kit.flag('done', [1.5, 1.5], [0.06, 2.8, -0.05], { turn: FRONT });
        kit.light('done', 3, [0, 2, 0], { strength: 0.5, day: 0 });
        kit.group({ at: [-1.25, 0, 0.5], turn: 0.5, scale: 1.35 }, () => hatchling(kit, 'done'));
      });
    },

    // Only the bones are left of it.
    ruin(kit, { level, state }) {
      const size = 0.78 + level * 0.06;
      kit.shade([4.8, 4.4], [0.1, 0.05, 0.1], 0.5);
      kit.post('soil', [2.1, 0.05], [0, 0, 0], { sides: 11, shade: 0.86 });
      kit.post('sand', [1.7, 0.05], [0.05, 0.03, 0.05], { sides: 9, shade: 0.72 });
      kit.group({ turn: -FRONT, scale: size, at: [-0.1, 0, -0.1] }, () => {
        for (let i = 0; i < 9; i++) kit.box('ivory', [0.24, 0.22, 0.26], [Math.sin(i * 0.5) * 0.12, 0.62 - Math.abs(i - 3.5) * 0.12, 1.3 - i * 0.38], { round: 0.06, tilt: (i - 3.5) * 0.08, shade: 0.92 });
        for (let i = 0; i < 5; i++) {
          const [z, tall] = [0.95 - i * 0.44, [0.9, 1.12, 1.16, 1.02, 0.78][i]];
          for (const side of [-1, 1]) {
            if (side < 0 && i === 3) continue;
            const joints = [[0.12, 0.62], [0.72, 0.82], [0.98, 0.3], [0.92, -0.05]].map(([x, y]) => [side * x * tall, y * tall, z]);
            joints.slice(1).forEach((end, k) => limb(kit, 'ivory', joints[k], end, [[0.1, 0.09, 0.075][k], [0.09, 0.075, 0.05][k]], { sides: 5 }));
          }
        }
        kit.group({ at: [0.1, 0.12, 1.85], turn: 0.5, lean: 0.3, scale: 1.25 }, () => skull(kit, 'soot', 0.24));
      });
      for (const [x, z, tall, lean] of [[-1.6, -1.1, 1.5, 0.12], [-1, -1.6, 1, -0.1], [1.5, -1.3, 0.8, -0.2], [-1.8, 0.4, 0.6, 0.2]]) kit.post('rock', [0.4, tall * size], [x, 0, z], { lean, shade: 0.9 });
      for (let i = 0; i < 6; i++) {
        const [x, , z] = spot(kit.random(-0.4, 2.2), kit.random(1.2, 2.1));
        kit.post(i % 2 ? 'rock' : 'stone', [kit.random(0.16, 0.3), kit.random(0.3, 0.7)], [x, 0.14, z], { tilt: TURN + kit.random(-0.2, 0.2), turn: kit.random(0, 3), shade: 0.9 });
      }
      kit.smoke('smoke', [-0.2, 0.7, -0.2], { size: 0.32, height: 2.6, count: 4, speed: 0.08 });
      if (state !== 'failed') return;
      // Whoever still comes closer gets to see red.
      for (const [x, z, turn] of [[2.35, 1.35, 0.95], [0.75, 2.6, 0.2]]) {
        kit.group({ at: [x, 0, z], turn }, () => {
          for (const side of [-1, 1]) {
            for (const lean of [-1, 1]) limb(kit, 'ivory', [side * 0.82 + lean * 0.26, 0, 0], [side * 0.82 - lean * 0.14, 1.12, lean * 0.05], [0.085], { sides: 5 });
          }
          for (const [y, tall] of [[0.68, 0.32], [0.24, 0.22]]) kit.box('failed', [2, tall, 0.08], [0, y, 0.14], { glow: 0.5, lean: 0.03 });
        });
      }
      kit.light('failed', 3.8, [1.8, 0.7, 2], { strength: 0.8, day: 0.08 });
    },

    home(kit, { awake }) {
      kit.shade([1.7, 1.7], [0, 0.05, 0], 0.34);
      const glow = awake ? 'light' : false;
      const kind = kit.pick(['egg', 'hide', 'hut']);
      if (kind === 'egg') {
        // An egg in a nest, for the youngest.
        kit.spun('crop', [[0.42, 0], [0.7, 0.2], [0.56, 0.26], [0, 0.16]], [0, 0, 0], { sides: 9 });
        kit.group({ at: [0, 0.1, 0] }, () => {
          egg(kit, 0.92, 'crew');
          kit.dome('crew', [0.43, 0.5], [0, 0.78, 0], { sides: 9, detail: 2 });
          for (let i = 0; i < 8; i++) kit.cone('crew', [0.15, 0.18], spot((i / 8) * TAU, 0.375, 0.84), { sides: 3, tilt: Math.PI });
        });
        kit.box('beam', [0.32, 0.42, 0.1], [0, 0.18, 0.44]);
        kit.box('door', [0.22, 0.34, 0.12], [0, 0.18, 0.46], { lit: glow });
      } else if (kind === 'hide') {
        // Hide over a few ribs.
        kit.post('crew', [0.62, 1.05], [0, 0, -0.62], { tilt: TURN, sides: 12 });
        for (const z of [-0.64, -0.14, 0.38]) kit.post('ivory', [0.665, 0.09], [0, 0, z], { tilt: TURN, sides: 12 });
        kit.post('door', [0.46, 0.05], [0, 0, 0.45], { tilt: TURN, sides: 10, lit: glow });
        for (const z of [-0.45, -0.15, 0.15]) kit.cone('ivory', [0.07, 0.2], [0, 0.6, z], { sides: 4 });
      } else {
        // A round hut with horns on.
        kit.post('wall', [0.5, 0.52, 0.47], [0, 0, 0], { sides: 9 });
        kit.cone('crew', [0.74, 0.72], [0, 0.48, 0], { sides: 9 });
        kit.cone('crew', [0.8, 0.2], [0, 0.45, 0], { sides: 9, shade: 0.84 });
        for (const side of [-1, 1]) chain(kit, 'ivory', [[[side * 0.26, 0.86, 0.1], 0.08], [[side * 0.5, 1, 0.2], 0.065], [[side * 0.56, 1.3, 0.24], 0.01]], { sides: 5 });
        kit.box('door', [0.3, 0.4, 0.07], [0, 0, 0.46], { lit: glow });
      }
      kit.bar('beam', [0.74, 0, 0.44], [0.74, 0.66, 0.44], 0.055);
      kit.ball('light', [0.09, 0.12, 0.09], [0.74, 0.74, 0.44], { detail: 0, lit: awake });
      if (awake) kit.light('light', 1.7, [0.4, 0.5, 0.7], { strength: 0.9, halo: 0.42, day: 0 });
    },

    worker(kit, { role, index }) {
      if (role === 'clearer') {
        // The top of an egg makes a good helmet.
        orc(kit, { suit: 'vest', hood: false });
        kit.dome('ivory', [0.225, 0.24], [0, 0.72, 0], { sides: 9 });
        for (let i = 0; i < 7; i++) kit.cone('ivory', [0.07, 0.1], spot((i / 7) * TAU, 0.2, 0.75), { sides: 4, tilt: Math.PI });
        kit.bar('wood', [0.27, 0.05, 0.14], [0.27, 0.98, 0.06], 0.05);
        kit.cone('metal', [0.07, 0.34], [0.27, 0.94, 0.08], { sides: 4, tilt: TURN + 0.2 });
        kit.cone('metal', [0.07, 0.28], [0.27, 0.94, 0.06], { sides: 4, tilt: -TURN + 0.2 });
      } else if (role === 'reviewer') {
        // Sheila looks at everything twice.
        orc(kit, { suit: 'reviewing', braids: true });
        kit.bar('ivory', [0.24, 0.26, 0.16], [0.28, 0.52, 0.28], 0.045);
        kit.ring('ember', [0.14, 0.06], [0.29, 0.64, 0.33], { tilt: TURN, sides: 10 });
      } else {
        orc(kit, { suit: 'crew' });
        if (index === 0) limb(kit, 'ivory', [0.23, 0.56, -0.42], [0.23, 0.56, 0.44], [0.055]);
        if (index === 0) for (const z of [-0.44, 0.46]) for (const y of [0.51, 0.61]) kit.ball('ivory', 0.07, [0.23, y, z], { detail: 0 });
        if (index === 1) kit.post('stone', [0.15, 0.26], [0, 0.22, 0.3], { shade: 1.1 });
        if (index === 2) {
          kit.bar('wood', [0.27, 0.12, 0.2], [0.27, 0.8, 0.06], 0.05);
          kit.box('stone', [0.17, 0.18, 0.3], [0.27, 0.76, 0.06], { shade: 0.9 });
        }
      }
    },

    // The clearing crew comes by air, in a basket.
    wagon(kit, { cargo }) {
      kit.moving({ at: [0, 2.35, -0.1], scale: 1.25 }, flyer => {
        flyerBody(flyer);
        flyer.ball('waiting', 0.09, [0, 0.62, 0.62], { detail: 0, glow: 1, blink: 0.8 });
        for (const side of [-1, 1]) {
          flyer.moving({}, wing => flyerWing(wing, side), (wing, t) => {
            wing.rotation.z = side * (0.12 + Math.sin(t * 3.4) * 0.42);
          });
        }
      }, (flyer, t) => {
        flyer.position.y = -Math.sin(t * 3.4) * 0.09;
      });
      for (const [x, z] of [[-0.46, 0.4], [0.46, 0.4], [-0.46, -0.55], [0.46, -0.55]]) kit.bar('crop', [x, 0.36, z], [x * 0.3, 2.2, z * 0.5 - 0.1], 0.035);
      kit.spun('wood', [[0.5, 0], [0.66, 0.12], [0.72, 0.42], [0.62, 0.42], [0.54, 0.14], [0, 0.12]], [0, 0, 0], { sides: 10 });
      kit.ring('vest', [0.68, 0.13], [0, 0.42, 0], { sides: 10 });
      kit.light('waiting', 2.2, [0, 0.8, 0], { strength: 0.6, halo: 0.6, day: 0.2 });
      if (cargo === 'rubble') {
        for (let i = 0; i < 9; i++) {
          const [x, , z] = spot(i * 2.4, 0.1 + (i % 3) * 0.17);
          kit.post(['rock', 'ivory', 'wood'][i % 3], [0.13, 0.42], [x, 0.24 + (i > 4 ? 0.16 : 0), z], { turn: i, tilt: 1.1 });
        }
      } else if (cargo === 'keepsake') {
        kit.group({ at: [0, 0.14, 0], scale: 0.86 }, () => kit.part('keepsake', { index: 0 }));
      } else {
        for (const [x, z] of [[-0.2, 0.1], [0.22, -0.12]]) kit.cone('vest', [0.15, 0.4], [x, 0.14, z], { sides: 7 });
        kit.bar('wood', [0.1, 0.2, 0.3], [0.3, 0.86, 0.4], 0.05);
      }
    },

    // Lava is a warm bath to those who are made of it.
    roamer(kit, { index }) {
      if (index % 3 === 0) {
        // A long-neck wades by, and a little one keeps up.
        for (const [z, size] of [[0.4, 0.8], [-1.5, 0.42]]) {
          kit.group({ at: [0, LAVA - 1 * size, z], scale: size }, () => {
            longNeckBody(kit, 'calm.0');
            kit.moving({ at: LONG_NECK }, neck => longNeck(neck, 2.1, 'calm.0'), (neck, t) => {
              neck.rotation.set(Math.sin(t * 0.6) * 0.09, Math.sin(t * 0.27) * 0.3, 0);
            });
          });
        }
      } else if (index % 3 === 1) {
        // The head and the tail of a rex, with someone small on top.
        kit.group({ at: [0, LAVA - 0.36, -0.1], scale: 0.95 }, () => {
          rexHead(kit);
          kit.group({ at: [0, 0.8, -0.12], scale: 0.86 }, () => hatchling(kit, 'calm.1'));
          kit.group({ at: [0, 0.2, -1.2] }, () => rexTail(kit));
        });
      } else {
        // An orc on a raft of stone.
        kit.slab('rock', [[-0.42, -0.8], [-0.56, 0.1], [-0.2, 0.9], [0.3, 0.85], [0.55, 0.05], [0.36, -0.82]], 0.24, [0, LAVA - 0.06, 0], { shade: 1.1, round: 0.05 });
        kit.group({ at: [0, LAVA + 0.18, -0.1] }, () => orc(kit, { suit: 'roof.3' }));
        kit.bar('wood', [0.28, -0.6, 0.05], [0.62, 0.55, -0.5], 0.05);
        kit.bar('ivory', [-0.3, LAVA + 0.18, 0.5], [-0.3, 0.12, 0.5], 0.05);
        lamp(kit, [-0.3, 0.02, 0.62]);
      }
      kit.light('lava', 2.4, [0, 0, 0.3], { strength: 0.8, day: 0 });
    },
  },
};
